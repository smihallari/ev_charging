package eu.citycollege.evcharging.exception;

/** Thrown when a requested slot overlaps an existing CONFIRMED booking. -> HTTP 409 */
public class BookingConflictException extends RuntimeException {
    public BookingConflictException(String message) {
        super(message);
    }
}
