package eu.citycollege.evcharging.service;

import eu.citycollege.evcharging.domain.Booking;
import eu.citycollege.evcharging.domain.BookingStatus;
import eu.citycollege.evcharging.domain.ChargingStation;
import eu.citycollege.evcharging.domain.Connector;
import eu.citycollege.evcharging.dto.ConnectorRequest;
import eu.citycollege.evcharging.dto.ConnectorResponse;
import eu.citycollege.evcharging.dto.OccupiedSlot;
import eu.citycollege.evcharging.exception.ResourceNotFoundException;
import eu.citycollege.evcharging.repository.BookingRepository;
import eu.citycollege.evcharging.repository.ConnectorRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;

@Service
public class ConnectorService {

    private final ConnectorRepository connectorRepository;
    private final ChargingStationService stationService;
    private final BookingRepository bookingRepository;

    public ConnectorService(ConnectorRepository connectorRepository,
                            ChargingStationService stationService,
                            BookingRepository bookingRepository) {
        this.connectorRepository = connectorRepository;
        this.stationService = stationService;
        this.bookingRepository = bookingRepository;
    }

    @Transactional(readOnly = true)
    public List<ConnectorResponse> findByStation(Long stationId) {
        stationService.getOrThrow(stationId); // 404 if station missing
        return connectorRepository.findByStationId(stationId).stream().map(this::toResponse).toList();
    }

    @Transactional
    public ConnectorResponse create(ConnectorRequest req) {
        ChargingStation station = stationService.getOrThrow(req.stationId());
        Connector connector = new Connector(req.type(), req.powerKw(), station);
        return toResponse(connectorRepository.save(connector));
    }

    @Transactional
    public ConnectorResponse update(Long id, ConnectorRequest req) {
        Connector connector = getOrThrow(id);
        connector.setType(req.type());
        connector.setPowerKw(req.powerKw());
        if (!connector.getStation().getId().equals(req.stationId())) {
            connector.setStation(stationService.getOrThrow(req.stationId()));
        }
        return toResponse(connectorRepository.save(connector));
    }

    @Transactional
    public void delete(Long id) {
        connectorRepository.delete(getOrThrow(id));
    }

    /** Occupied (CONFIRMED) windows on a connector for a date; clients derive free slots. */
    @Transactional(readOnly = true)
    public List<OccupiedSlot> occupiedSlots(Long connectorId, LocalDate date) {
        getOrThrow(connectorId);
        return bookingRepository
                .findByConnectorAndDate(connectorId, date, BookingStatus.CONFIRMED).stream()
                .map(b -> new OccupiedSlot(b.getStartTime(), b.getEndTime()))
                .toList();
    }

    public Connector getOrThrow(Long id) {
        return connectorRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Connector not found: " + id));
    }

    private ConnectorResponse toResponse(Connector c) {
        return new ConnectorResponse(c.getId(), c.getType().name(), c.getPowerKw(), c.getStation().getId());
    }
}
