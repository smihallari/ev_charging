package group11.dto;

import group11.domain.ConnectorType;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

public record ConnectorRequest(
        @NotNull ConnectorType type,
        @Positive Double powerKw,
        @NotNull Long stationId
) {}
