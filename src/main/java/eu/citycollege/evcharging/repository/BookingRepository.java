package eu.citycollege.evcharging.repository;

import eu.citycollege.evcharging.domain.Booking;
import eu.citycollege.evcharging.domain.BookingStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public interface BookingRepository extends JpaRepository<Booking, Long> {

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
              AND b.status = eu.citycollege.evcharging.domain.BookingStatus.CONFIRMED
              AND b.startsAt < :endsAt
              AND b.endsAt   > :startsAt
              AND b.id <> :excludeId
            """)
    List<Booking> findConflicts(@Param("connectorId") Long connectorId,
                                @Param("startsAt") LocalDateTime startsAt,
                                @Param("endsAt") LocalDateTime endsAt,
                                @Param("excludeId") Long excludeId);

    /** Occupied windows for a connector on a given date (used to render availability). */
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
}
