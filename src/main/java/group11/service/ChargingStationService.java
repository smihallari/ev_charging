package group11.service;

import group11.domain.ChargingStation;
import group11.domain.Connector;
import group11.dto.ConnectorResponse;
import group11.dto.StationAvailability;
import group11.dto.StationRequest;
import group11.dto.StationResponse;
import group11.exception.ResourceNotFoundException;
import group11.repository.BookingRepository;
import group11.repository.ChargingStationRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;

@Service
public class ChargingStationService {

    private final ChargingStationRepository stationRepository;
    private final BookingRepository bookingRepository;

    // Slot grid configuration — externalised so backend and client can be
    // brought into agreement without a code change. Defaults mirror the
    // frontend's config.js so the two stay aligned out of the box.
    private final int slotStartHour;
    private final int slotEndHour;

    public ChargingStationService(ChargingStationRepository stationRepository,
                                  BookingRepository bookingRepository,
                                  @Value("${app.slots.start-hour:8}") int slotStartHour,
                                  @Value("${app.slots.end-hour:22}")  int slotEndHour) {
        this.stationRepository = stationRepository;
        this.bookingRepository = bookingRepository;
        this.slotStartHour = slotStartHour;
        this.slotEndHour   = slotEndHour;
    }

    @Transactional(readOnly = true)
    public List<StationResponse> findAll() {
        return stationRepository.findAll().stream().map(this::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public StationResponse findById(Long id) {
        return toResponse(getOrThrow(id));
    }

    @Transactional
    public StationResponse create(StationRequest req) {
        ChargingStation station = new ChargingStation(
                req.name(), req.address(), req.latitude(), req.longitude());
        return toResponse(stationRepository.save(station));
    }

    @Transactional
    public StationResponse update(Long id, StationRequest req) {
        ChargingStation station = getOrThrow(id);
        station.setName(req.name());
        station.setAddress(req.address());
        station.setLatitude(req.latitude());
        station.setLongitude(req.longitude());
        return toResponse(stationRepository.save(station));
    }

    @Transactional
    public StationResponse setAvailability(Long id, boolean active) {
        ChargingStation station = getOrThrow(id);
        station.setActive(active);
        return toResponse(stationRepository.save(station));
    }

    @Transactional
    public void delete(Long id) {
        ChargingStation station = getOrThrow(id);
        stationRepository.delete(station);
    }

    /**
     * Single-query per-station availability summary. See
     * {@link BookingRepository#findStationAvailability} for the SQL.
     * <p>
     * Returns one row per <em>admin-active</em> station; offline stations
     * are dropped here rather than left for the client to filter, since the
     * frontend semantic of "available" already implies admin-active.
     */
    @Transactional(readOnly = true)
    public List<StationAvailability> findAvailability(LocalDate date) {
        List<Object[]> rows =
                bookingRepository.findStationAvailability(date, slotStartHour, slotEndHour);

        return rows.stream().map(r -> new StationAvailability(
                ((Number)  r[0]).longValue(),
                ((Number)  r[1]).longValue(),
                ((Boolean) r[2])
        )).toList();
    }

    public ChargingStation getOrThrow(Long id) {
        return stationRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Charging station not found: " + id));
    }

    private StationResponse toResponse(ChargingStation s) {
        List<ConnectorResponse> connectors = s.getConnectors().stream()
                .map(this::toConnectorResponse)
                .toList();
        return new StationResponse(
                s.getId(), s.getName(), s.getAddress(),
                s.getLatitude(), s.getLongitude(), s.isActive(), connectors);
    }

    private ConnectorResponse toConnectorResponse(Connector c) {
        return new ConnectorResponse(c.getId(), c.getType().name(), c.getPowerKw(), c.getStation().getId());
    }
}
