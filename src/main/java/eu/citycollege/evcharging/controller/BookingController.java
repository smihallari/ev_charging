package eu.citycollege.evcharging.controller;

import eu.citycollege.evcharging.dto.BookingResponse;
import eu.citycollege.evcharging.dto.CreateBookingRequest;
import eu.citycollege.evcharging.dto.UpdateBookingRequest;
import eu.citycollege.evcharging.service.BookingService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/bookings")
public class BookingController {

    private final BookingService bookingService;

    public BookingController(BookingService bookingService) {
        this.bookingService = bookingService;
    }

    @PostMapping
    public ResponseEntity<BookingResponse> create(@Valid @RequestBody CreateBookingRequest request,
                                                  Authentication auth) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(bookingService.create(auth.getName(), request));
    }

    /** A driver's own bookings. */
    @GetMapping("/me")
    public List<BookingResponse> myBookings(Authentication auth) {
        return bookingService.findMine(auth.getName());
    }

    /** ADMIN-only: every booking in the system. */
    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public List<BookingResponse> all() {
        return bookingService.findAll();
    }

    @GetMapping("/{id}")
    public BookingResponse get(@PathVariable Long id, Authentication auth) {
        return bookingService.findById(id, auth.getName(), isAdmin(auth));
    }

    @PutMapping("/{id}")
    public BookingResponse update(@PathVariable Long id,
                                  @Valid @RequestBody UpdateBookingRequest request,
                                  Authentication auth) {
        return bookingService.update(id, request, auth.getName(), isAdmin(auth));
    }

    /** Cancel (soft) — owner or admin. */
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> cancel(@PathVariable Long id, Authentication auth) {
        bookingService.cancel(id, auth.getName(), isAdmin(auth));
        return ResponseEntity.noContent().build();
    }

    /** Hard delete — ADMIN only. */
    @DeleteMapping("/{id}/purge")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> purge(@PathVariable Long id) {
        bookingService.adminDelete(id);
        return ResponseEntity.noContent().build();
    }

    private boolean isAdmin(Authentication auth) {
        return auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch("ROLE_ADMIN"::equals);
    }
}
