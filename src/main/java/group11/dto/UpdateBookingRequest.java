package group11.dto;

import com.fasterxml.jackson.annotation.JsonFormat;

import group11.domain.BookingStatus;
import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;
import java.time.LocalTime;

public record UpdateBookingRequest(
                @NotNull @JsonFormat(pattern = "yyyy-MM-dd") LocalDate date,
                @NotNull @JsonFormat(pattern = "HH:mm") LocalTime startTime,
                @NotNull @JsonFormat(pattern = "HH:mm") LocalTime endTime,
                BookingStatus status) {
}
