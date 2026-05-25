package group11.repository;

import group11.domain.Booking;
import group11.domain.BookingStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

// extends JpaRepository<Booking, Long>. You write an interface and never implement it
// Spring Data generates the implementation at runtime
public interface BookingRepository extends JpaRepository<Booking, Long> {

  // derived query, spring Data does it for me.
  // find all bookings where booking.user.username = the argument , descending.
  List<Booking> findByUserUsernameOrderByStartsAtDesc(String username);

  /**
   * Application-level pre-check for overlapping CONFIRMED bookings on the same
   * connector. Two half-open intervals [s1,e1) and [s2,e2) overlap iff
   * s1 < e2 AND s2 < e1. This is a friendly fast-fail; the authoritative guard
   * is the database GiST exclusion constraint (see Flyway V1).
   */
  @Query("""
      SELECT b FROM Booking b
      WHERE b.connector.id = :connectorId
        AND b.status = group11.domain.BookingStatus.CONFIRMED
        AND b.startsAt < :endsAt
        AND b.endsAt   > :startsAt
        AND b.id <> :excludeId
      """)
  List<Booking> findConflicts(@Param("connectorId") Long connectorId,
      @Param("startsAt") LocalDateTime startsAt,
      @Param("endsAt") LocalDateTime endsAt,
      @Param("excludeId") Long excludeId);

  /**
   * Occupied windows for a connector on a given date (used to render
   * availability).
   */
  @Query("""
      SELECT b FROM Booking b
      WHERE b.connector.id = :connectorId
        AND b.bookingDate = :date
        AND b.status = :status
      ORDER BY b.startTime ASC
      """)
  List<Booking> findByConnectorAndDate(@Param("connectorId") Long connectorId,
      @Param("date") LocalDate date,
      @Param("status") BookingStatus status);

  /**
   * Per-station availability summary in a single round trip. Returns one row
   * per active station, even when its free-connector-count is zero, so the
   * caller can render every active station with its current "is bookable"
   * flag without extra fan-out.
   *
   * <h4>Logic</h4>
   * The configured day-range (slotStartHour..slotEndHour) is materialised in
   * SQL via {@code generate_series} into one hour-long candidate slot per
   * (date, hour). For every connector, a candidate slot is "free" iff no
   * CONFIRMED booking overlaps it — using the same half-open overlap
   * predicate that the GiST exclusion constraint uses
   * ({@code b.starts_at < slot_end AND b.ends_at > slot_start}). Slots whose
   * start is already in the past (relative to {@code now()}) are dropped
   * so the "free" answer remains useful for same-day queries late in the day.
   * A connector with at least one such slot is counted as free, and the
   * aggregation rolls those counts up per station.
   *
   * <h4>Why native SQL</h4>
   * JPQL has no equivalent of {@code generate_series}; materialising the
   * slot grid client-side would defeat the point of this endpoint. The
   * project is already Postgres-only (the GiST {@code EXCLUDE} constraint
   * in Flyway V1 won't run on any other dialect), so a native query trades
   * no real portability for substantial clarity and a single round trip.
   *
   * <h4>Why {@code CAST(... AS ...)} and not {@code ::} casts</h4>
   * Hibernate parses the query string looking for {@code :name} JPA-style
   * named parameters and mistakes Postgres' shorthand {@code ::TYPE} cast
   * operator for one of them, producing a SQL syntax error at runtime
   * (SQLSTATE 42601). The standard SQL {@code CAST(expr AS type)} syntax
   * avoids the collision entirely.
   *
   * <h4>Returned rows</h4>
   * Each row is a 3-tuple, mapped in
   * {@link group11.service.ChargingStationService} to a
   * {@link group11.dto.StationAvailability}:
   * <pre>
   *   [0] station_id           (Number)  → Long
   *   [1] free_connector_count (Number)  → long
   *   [2] has_free_connector   (Boolean)
   * </pre>
   */
  @Query(value = """
      WITH params AS (
          SELECT
              CAST(:date AS DATE)          AS the_date,
              CAST(:slotStartHour AS INT)  AS slot_start_hour,
              CAST(:slotEndHour   AS INT)  AS slot_end_hour
      ),
      slots AS (
          SELECT
              p.the_date + CAST(h || ' hours'       AS interval)  AS slot_start,
              p.the_date + CAST((h + 1) || ' hours' AS interval)  AS slot_end
          FROM params p,
               generate_series(p.slot_start_hour, p.slot_end_hour - 1) AS h
      ),
      free_connector_slots AS (
          SELECT c.id AS connector_id,
                 c.station_id
          FROM connectors c
          CROSS JOIN slots s
          WHERE s.slot_start > now()
            AND NOT EXISTS (
                SELECT 1 FROM bookings b
                WHERE b.connector_id = c.id
                  AND b.status = 'CONFIRMED'
                  AND b.starts_at < s.slot_end
                  AND b.ends_at   > s.slot_start
            )
      ),
      free_connectors AS (
          SELECT DISTINCT connector_id, station_id
          FROM free_connector_slots
      )
      SELECT st.id                                              AS station_id,
             CAST(COALESCE(COUNT(fc.connector_id), 0) AS BIGINT) AS free_connector_count,
             CAST(COUNT(fc.connector_id) > 0 AS BOOLEAN)         AS has_free_connector
      FROM charging_stations st
      LEFT JOIN free_connectors fc ON fc.station_id = st.id
      WHERE st.active = TRUE
      GROUP BY st.id
      ORDER BY st.id
      """, nativeQuery = true)
  List<Object[]> findStationAvailability(@Param("date") LocalDate date,
                                         @Param("slotStartHour") int slotStartHour,
                                         @Param("slotEndHour") int slotEndHour);
}