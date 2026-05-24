package group11.dto;

import java.util.List;

public record StationResponse(
                Long id,
                String name,
                String address,
                double latitude,
                double longitude,
                boolean active,

                List<ConnectorResponse> connectors) {
}
