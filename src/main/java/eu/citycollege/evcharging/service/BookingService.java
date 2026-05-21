package eu.citycollege.evcharging.service;

import eu.citycollege.evcharging.domain.Booking;
import eu.citycollege.evcharging.domain.BookingStatus;
import eu.citycollege.evcharging.domain.Connector;
import eu.citycollege.evcharging.domain.User;
import eu.citycollege.evcharging.dto.BookingResponse;
import eu.citycollege.evcharging.dto.CreateBookingRequest;
import eu.citycollege.evcharging.dto.UpdateBookingRequest;
import eu.citycollege.evcharging.exception.BadRequestException;
import eu.citycollege.evcharging.exception.BookingConflictException;
import eu.citycollege.evcharging.exception.ForbiddenException;
import eu.citycollege.evcharging.exception.ResourceNotFoundException;
import eu.citycollege.evcharging.repository.BookingRepository;
import eu.citycollege.evcharging.repository.UserRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;

@Service
public class BookingService {

    private final BookingRepository bookingRepository;
    private final UserRepository userRepository;
    private final ConnectorService connectorService;

    public BookingService(BookingRepository bookingRepository,
                          UserRepository userRepository,
                          ConnectorService connectorService) {
        this.bookingRepository = bookingRepository;
        this.userRepository = userRepository;
        this.connectorService = connectorService;
    }

    @Transactional
    public BookingResponse create(String username, CreateBookingRequest req) {
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + username));
        Connector connector = connectorService.getOrThrow(req.connectorId());

        validateWindow(req.date(), req.startTime(), req.endTime());

        Booking booking = new Booking(user, connector, req.date(), req.startTime(), req.endTime());
        guardOverlap(connector.getId(), booking.getStartsAt(), booking.getEndsAt(), -1L);

        return saveCatchingConstraint(booking);
    }

    @Transactional(readOnly = true)
    public List<BookingResponse> findMine(String username) {
        return bookingRepository.findByUserUsernameOrderByStartsAtDesc(username).stream()
                .map(this::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public List<BookingResponse> findAll() {
        return bookingRepository.findAll().stream().map(this::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public BookingResponse findById(Long id, String username, boolean isAdmin) {
        return toResponse(getOwnedOrThrow(id, username, isAdmin));
    }

    @Transactional
    public BookingResponse update(Long id, UpdateBookingRequest req, String username, boolean isAdmin) {
        Booking booking = getOwnedOrThrow(id, username, isAdmin);
        ensureModifiable(booking);
        validateWindow(req.date(), req.startTime(), req.endTime());

        booking.applyTimes(req.date(), req.startTime(), req.endTime());
        guardOverlap(booking.getConnector().getId(), booking.getStartsAt(), booking.getEndsAt(), booking.getId());

        return saveCatchingConstraint(booking);
    }

    /** Soft-cancels the booking (status -> CANCELLED), freeing the slot. */
    @Transactional
    public void cancel(Long id, String username, boolean isAdmin) {
        Booking booking = getOwnedOrThrow(id, username, isAdmin);
        ensureModifiable(booking);
        booking.setStatus(BookingStatus.CANCELLED);
        bookingRepository.save(booking);
    }

    /** Hard-deletes a booking row. ADMIN-only at the controller layer. */
    @Transactional
    public void adminDelete(Long id) {
        Booking booking = bookingRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Booking not found: " + id));
        bookingRepository.delete(booking);
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    private Booking getOwnedOrThrow(Long id, String username, boolean isAdmin) {
        Booking booking = bookingRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Booking not found: " + id));
        if (!isAdmin && !booking.getUser().getUsername().equals(username)) {
            throw new ForbiddenException("You can only access your own bookings");
        }
        return booking;
    }

    private void validateWindow(LocalDate date, LocalTime start, LocalTime end) {
        if (!end.isAfter(start)) {
            throw new BadRequestException("End time must be after start time");
        }
        LocalDateTime startsAt = LocalDateTime.of(date, start);
        if (startsAt.isBefore(LocalDateTime.now())) {
            throw new BadRequestException("Cannot book a slot in the past");
        }
    }

    private void ensureModifiable(Booking booking) {
        if (booking.getStatus() != BookingStatus.CONFIRMED) {
            throw new BadRequestException("Only confirmed bookings can be modified or cancelled");
        }
        if (!booking.getStartsAt().isAfter(LocalDateTime.now())) {
            throw new BadRequestException("Bookings can only be changed before the reserved slot begins");
        }
    }

    /** Application-level fast-fail overlap check. The DB constraint is the final authority. */
    private void guardOverlap(Long connectorId, LocalDateTime startsAt, LocalDateTime endsAt, Long excludeId) {
        List<Booking> conflicts = bookingRepository.findConflicts(connectorId, startsAt, endsAt, excludeId);
        if (!conflicts.isEmpty()) {
            throw new BookingConflictException("This connector is already booked for the requested time");
        }
    }

    /**
     * Persists the booking. Even if two concurrent requests both pass the
     * application pre-check, the database GiST exclusion constraint guarantees
     * that at most one CONFIRMED booking can occupy a connector window — the
     * loser's flush fails and is surfaced as a 409 conflict.
     */
    private BookingResponse saveCatchingConstraint(Booking booking) {
        try {
            Booking saved = bookingRepository.saveAndFlush(booking);
            return toResponse(saved);
        } catch (DataIntegrityViolationException ex) {
            throw new BookingConflictException("The requested slot was just taken by another booking");
        }
    }

    private BookingResponse toResponse(Booking b) {
        Connector c = b.getConnector();
        return new BookingResponse(
                b.getId(),
                b.getUser().getUsername(),
                c.getStation().getId(),
                c.getStation().getName(),
                c.getId(),
                c.getType().name(),
                b.getBookingDate(),
                b.getStartTime(),
                b.getEndTime(),
                b.getStatus().name());
    }
}
