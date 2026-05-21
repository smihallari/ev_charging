package eu.citycollege.evcharging.dto;

import com.fasterxml.jackson.annotation.JsonFormat;

import java.time.LocalTime;

/** A taken time window on a connector (no driver PII is exposed). */
public record OccupiedSlot(
        @JsonFormat(pattern = "HH:mm") LocalTime startTime,
        @JsonFormat(pattern = "HH:mm") LocalTime endTime
) {}
