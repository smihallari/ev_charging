package group11.dto;

/**
 * Per-station availability summary for a given date. Returned by
 * {@code GET /api/stations/free?date=...}.
 * <p>
 * A station is considered "free" if it is admin-active AND has at least one
 * connector with at least one bookable hour-slot on the requested date that
 * is not already covered by a CONFIRMED booking. The aggregation is done in
 * a single SQL query (see {@code BookingRepository#findStationAvailability})
 * to avoid an N+1 fan-out where the client would otherwise have to issue
 * one /availability request per connector per filter click.
 *
 * @param stationId           the station's id
 * @param freeConnectorCount  number of that station's connectors with at
 *                            least one free slot on the requested date
 * @param hasFreeConnector    convenience flag — true iff {@code freeConnectorCount > 0}
 */
public record StationAvailability(
        Long stationId,
        long freeConnectorCount,
        boolean hasFreeConnector
) {}
