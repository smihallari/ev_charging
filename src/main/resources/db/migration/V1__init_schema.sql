-- ============================================================================
-- V1: Initial schema for the EV charging station booking system
-- ============================================================================

-- Required for the GiST exclusion constraint that prevents overlapping bookings.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ── Users ────────────────────────────────────────────────────────────────────
CREATE TABLE users (
    id        BIGSERIAL PRIMARY KEY,
    username  VARCHAR(100) NOT NULL UNIQUE,
    password  VARCHAR(255) NOT NULL,          -- BCrypt hash
    full_name VARCHAR(150) NOT NULL,
    role      VARCHAR(20)  NOT NULL CHECK (role IN ('DRIVER', 'ADMIN')),
    enabled   BOOLEAN      NOT NULL DEFAULT TRUE
);

-- ── Charging stations ────────────────────────────────────────────────────────
CREATE TABLE charging_stations (
    id        BIGSERIAL PRIMARY KEY,
    name      VARCHAR(150) NOT NULL,
    address   VARCHAR(255) NOT NULL,
    latitude  DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL
);

-- ── Connectors ───────────────────────────────────────────────────────────────
CREATE TABLE connectors (
    id         BIGSERIAL PRIMARY KEY,
    type       VARCHAR(30) NOT NULL CHECK (type IN ('TYPE2', 'CCS', 'CHADEMO', 'TESLA')),
    power_kw   DOUBLE PRECISION,
    station_id BIGINT NOT NULL REFERENCES charging_stations(id) ON DELETE CASCADE
);
CREATE INDEX idx_connectors_station ON connectors(station_id);

-- ── Bookings ─────────────────────────────────────────────────────────────────
CREATE TABLE bookings (
    id           BIGSERIAL PRIMARY KEY,
    user_id      BIGINT NOT NULL REFERENCES users(id),
    connector_id BIGINT NOT NULL REFERENCES connectors(id) ON DELETE CASCADE,
    booking_date DATE  NOT NULL,
    start_time   TIME  NOT NULL,
    end_time     TIME  NOT NULL,
    starts_at    TIMESTAMP NOT NULL,
    ends_at      TIMESTAMP NOT NULL,
    status       VARCHAR(20) NOT NULL CHECK (status IN ('CONFIRMED', 'CANCELLED', 'COMPLETED')),
    version      BIGINT NOT NULL DEFAULT 0,
    created_at   TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT chk_time_order CHECK (ends_at > starts_at)
);
CREATE INDEX idx_bookings_user           ON bookings(user_id);
CREATE INDEX idx_bookings_connector_date ON bookings(connector_id, booking_date);

-- ----------------------------------------------------------------------------
-- Concurrency guard: no two CONFIRMED bookings may overlap on the same connector.
-- Enforced by the database itself (GiST + btree_gist), so it holds even under
-- simultaneous transactions served by different application instances.
-- The half-open range '[)' treats back-to-back bookings (e.g. 10-11 and 11-12)
-- as NON-overlapping.
-- ----------------------------------------------------------------------------
ALTER TABLE bookings
    ADD CONSTRAINT no_overlapping_confirmed_bookings
    EXCLUDE USING gist (
        connector_id WITH =,
        tsrange(starts_at, ends_at, '[)') WITH &&
    ) WHERE (status = 'CONFIRMED');
