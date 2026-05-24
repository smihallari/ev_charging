package group11.domain;

import jakarta.persistence.*;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;

/**
 * A reservation of a connector for a time window.
 * <p>
 * {@code bookingDate}, {@code startTime} and {@code endTime} are kept for
 * display
 * (matching the assessment's required fields). {@code startsAt}/{@code endsAt}
 * are
 * the derived absolute timestamps used by the database GiST exclusion
 * constraint and
 * by overlap queries. The {@code version} column enables JPA optimistic
 * locking.
 */
@Entity // <- means this class is a database table
@Table(name = "bookings") // <- the table name in the database, matches the one flyway created
public class Booking {

    @Id // primary key
    @GeneratedValue(strategy = GenerationType.IDENTITY) // let postgres handle it, not us
    private Long id;

    // many bookings by same user can be made, and we fetch them only when needed
    // (lazy)
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false) // join by user_id column, not null
    private User user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "connector_id", nullable = false)
    private Connector connector;

    @Column(name = "booking_date", nullable = false)
    private LocalDate bookingDate;

    @Column(name = "start_time", nullable = false)
    private LocalTime startTime;

    @Column(name = "end_time", nullable = false)
    private LocalTime endTime;

    @Column(name = "starts_at", nullable = false)
    private LocalDateTime startsAt;

    @Column(name = "ends_at", nullable = false)
    private LocalDateTime endsAt;

    @Enumerated(EnumType.STRING) // store confirmed as string, so we can add more to the future
    @Column(nullable = false, length = 20)
    private BookingStatus status;

    // does not stop two people creating two bookings at the same time, but stops
    // two people editing
    // the same booking row.
    @Version
    private Long version;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    protected Booking() {
    }

    public Booking(User user, Connector connector, LocalDate bookingDate,
            LocalTime startTime, LocalTime endTime) {
        this.user = user;
        this.connector = connector;
        applyTimes(bookingDate, startTime, endTime);
        this.status = BookingStatus.CONFIRMED;
        this.createdAt = LocalDateTime.now();
    }

    /** Sets the date/time fields and recomputes the derived absolute timestamps. */
    public void applyTimes(LocalDate date, LocalTime start, LocalTime end) {
        this.bookingDate = date;
        this.startTime = start;
        this.endTime = end;
        this.startsAt = LocalDateTime.of(date, start);
        this.endsAt = LocalDateTime.of(date, end);
    }

    public Long getId() {
        return id;
    }

    public User getUser() {
        return user;
    }

    public Connector getConnector() {
        return connector;
    }

    public LocalDate getBookingDate() {
        return bookingDate;
    }

    public LocalTime getStartTime() {
        return startTime;
    }

    public LocalTime getEndTime() {
        return endTime;
    }

    public LocalDateTime getStartsAt() {
        return startsAt;
    }

    public LocalDateTime getEndsAt() {
        return endsAt;
    }

    public BookingStatus getStatus() {
        return status;
    }

    public void setStatus(BookingStatus status) {
        this.status = status;
    }

    public Long getVersion() {
        return version;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }
}
