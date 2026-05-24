package group11.dto;

public record ConnectorResponse(
        Long id,
        String type,
        Double powerKw,
        Long stationId
) {}
