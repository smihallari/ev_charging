package eu.citycollege.evcharging.dto;

import com.fasterxml.jackson.annotation.JsonFormat;

import java.time.LocalDate;
import java.time.LocalTime;

public record BookingResponse(
        Long id,
        String username,
        Long stationId,
        String stationName,
        Long connectorId,
        String connectorType,
        @JsonFormat(pattern = "yyyy-MM-dd") LocalDate date,
        @JsonFormat(pattern = "HH:mm") LocalTime startTime,
        @JsonFormat(pattern = "HH:mm") LocalTime endTime,
        String status
) {}
