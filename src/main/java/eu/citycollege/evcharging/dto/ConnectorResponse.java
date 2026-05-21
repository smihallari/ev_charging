package eu.citycollege.evcharging.dto;

public record ConnectorResponse(
        Long id,
        String type,
        Double powerKw,
        Long stationId
) {}
