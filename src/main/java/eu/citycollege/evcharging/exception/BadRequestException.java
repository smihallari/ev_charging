package eu.citycollege.evcharging.exception;

/** Thrown for semantically invalid requests (e.g. end before start, past dates). -> HTTP 400 */
public class BadRequestException extends RuntimeException {
    public BadRequestException(String message) {
        super(message);
    }
}
