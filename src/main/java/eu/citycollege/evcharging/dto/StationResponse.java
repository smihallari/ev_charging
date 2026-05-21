package eu.citycollege.evcharging.dto;

import java.util.List;

public record StationResponse(
        Long id,
        String name,
        String address,
        double latitude,
        double longitude,
        List<ConnectorResponse> connectors
) {}
