package eu.citycollege.evcharging.repository;

import eu.citycollege.evcharging.domain.ChargingStation;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ChargingStationRepository extends JpaRepository<ChargingStation, Long> {
}
