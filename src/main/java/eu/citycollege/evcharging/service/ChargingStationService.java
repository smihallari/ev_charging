package eu.citycollege.evcharging.service;

import eu.citycollege.evcharging.domain.ChargingStation;
import eu.citycollege.evcharging.domain.Connector;
import eu.citycollege.evcharging.dto.ConnectorResponse;
import eu.citycollege.evcharging.dto.StationRequest;
import eu.citycollege.evcharging.dto.StationResponse;
import eu.citycollege.evcharging.exception.ResourceNotFoundException;
import eu.citycollege.evcharging.repository.ChargingStationRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class ChargingStationService {

    private final ChargingStationRepository stationRepository;

    public ChargingStationService(ChargingStationRepository stationRepository) {
        this.stationRepository = stationRepository;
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
    public void delete(Long id) {
        ChargingStation station = getOrThrow(id);
        stationRepository.delete(station);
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
                s.getLatitude(), s.getLongitude(), connectors);
    }

    private ConnectorResponse toConnectorResponse(Connector c) {
        return new ConnectorResponse(c.getId(), c.getType().name(), c.getPowerKw(), c.getStation().getId());
    }
}
