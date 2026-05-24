package group11.exception;

/** Thrown when a user attempts to act on a resource they do not own. -> HTTP 403 */
public class ForbiddenException extends RuntimeException {
    public ForbiddenException(String message) {
        super(message);
    }
}
