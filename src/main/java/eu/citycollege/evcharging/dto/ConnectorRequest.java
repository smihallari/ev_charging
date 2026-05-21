package eu.citycollege.evcharging.dto;

import eu.citycollege.evcharging.domain.ConnectorType;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

public record ConnectorRequest(
        @NotNull ConnectorType type,
        @Positive Double powerKw,
        @NotNull Long stationId
) {}
