-- Adds an availability flag so admins can take a whole station offline.
-- Existing rows default to active.
ALTER TABLE charging_stations
    ADD COLUMN active BOOLEAN NOT NULL DEFAULT TRUE;