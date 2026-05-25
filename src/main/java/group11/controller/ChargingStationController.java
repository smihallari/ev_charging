package group11.controller;

import group11.dto.AvailabilityRequest;
import group11.dto.StationAvailability;
import group11.dto.StationRequest;
import group11.dto.StationResponse;
import group11.service.ChargingStationService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/stations")
public class ChargingStationController {

    private final ChargingStationService stationService;

    public ChargingStationController(ChargingStationService stationService) {
        this.stationService = stationService;
    }

    @GetMapping
    public List<StationResponse> list() {
        return stationService.findAll();
    }

    /**
     * Per-station availability summary for a date, computed in a single
     * round trip. Replaces the otherwise-N+1 client-side fan-out where
     * the sidebar's "Available" filter would have to issue one
     * /availability request per connector. Authenticated users only —
     * mirrors the auth posture of the rest of /api/stations.
     */
    @GetMapping("/free")
    public List<StationAvailability> availability(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return stationService.findAvailability(date);
    }

    @GetMapping("/{id}")
    public StationResponse get(@PathVariable Long id) {
        return stationService.findById(id);
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<StationResponse> create(@Valid @RequestBody StationRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(stationService.create(request));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public StationResponse update(@PathVariable Long id, @Valid @RequestBody StationRequest request) {
        return stationService.update(id, request);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        stationService.delete(id);
        return ResponseEntity.noContent().build();
    }

    @PatchMapping("/{id}/availability")
    @PreAuthorize("hasRole('ADMIN')")
    public StationResponse setAvailability(@PathVariable Long id,
            @Valid @RequestBody AvailabilityRequest request) {
        return stationService.setAvailability(id, request.active());
    }
}
