package eu.citycollege.evcharging.dto;

import java.time.Instant;

public record AuthResponse(
        String token,
        String tokenType,
        String username,
        String role,
        Instant expiresAt
) {}
