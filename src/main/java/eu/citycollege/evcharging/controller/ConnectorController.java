package eu.citycollege.evcharging.controller;

import eu.citycollege.evcharging.dto.ConnectorRequest;
import eu.citycollege.evcharging.dto.ConnectorResponse;
import eu.citycollege.evcharging.dto.OccupiedSlot;
import eu.citycollege.evcharging.service.ConnectorService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/connectors")
public class ConnectorController {

    private final ConnectorService connectorService;

    public ConnectorController(ConnectorService connectorService) {
        this.connectorService = connectorService;
    }

    @GetMapping
    public List<ConnectorResponse> byStation(@RequestParam Long stationId) {
        return connectorService.findByStation(stationId);
    }

    /** Occupied windows for a connector on a date; the client renders free slots from these. */
    @GetMapping("/{id}/availability")
    public List<OccupiedSlot> availability(
            @PathVariable Long id,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return connectorService.occupiedSlots(id, date);
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ConnectorResponse> create(@Valid @RequestBody ConnectorRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(connectorService.create(request));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ConnectorResponse update(@PathVariable Long id, @Valid @RequestBody ConnectorRequest request) {
        return connectorService.update(id, request);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        connectorService.delete(id);
        return ResponseEntity.noContent().build();
    }
}
