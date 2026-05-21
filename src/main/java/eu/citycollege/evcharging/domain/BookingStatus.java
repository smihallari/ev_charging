package eu.citycollege.evcharging.domain;

/**
 * Lifecycle of a booking. Only CONFIRMED bookings occupy a slot and participate
 * in the database overlap-exclusion constraint.
 */
public enum BookingStatus {
    CONFIRMED,
    CANCELLED,
    COMPLETED
}
