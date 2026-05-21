package eu.citycollege.evcharging.repository;

import eu.citycollege.evcharging.domain.Connector;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ConnectorRepository extends JpaRepository<Connector, Long> {
    List<Connector> findByStationId(Long stationId);
}
