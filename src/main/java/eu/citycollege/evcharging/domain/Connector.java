package eu.citycollege.evcharging.domain;

import jakarta.persistence.*;

@Entity
@Table(name = "connectors")
public class Connector {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private ConnectorType type;

    @Column(name = "power_kw")
    private Double powerKw;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "station_id", nullable = false)
    private ChargingStation station;

    protected Connector() {
    }

    public Connector(ConnectorType type, Double powerKw, ChargingStation station) {
        this.type = type;
        this.powerKw = powerKw;
        this.station = station;
    }

    public Long getId() {
        return id;
    }

    public ConnectorType getType() {
        return type;
    }

    public void setType(ConnectorType type) {
        this.type = type;
    }

    public Double getPowerKw() {
        return powerKw;
    }

    public void setPowerKw(Double powerKw) {
        this.powerKw = powerKw;
    }

    public ChargingStation getStation() {
        return station;
    }

    public void setStation(ChargingStation station) {
        this.station = station;
    }
}
