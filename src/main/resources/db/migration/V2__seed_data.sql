-- ============================================================================
-- V2: Seed data
-- Default credentials (CHANGE in production):
--   admin    / admin123   (ADMIN)
--   driver01 / driver123  (DRIVER)
--   driver02 / driver123  (DRIVER)
-- Password hashes are BCrypt (cost 10).
-- ============================================================================

INSERT INTO users (username, password, full_name, role) VALUES
    ('admin',    '$2b$10$96AK6mSCsZEhzIMmpRLO3.L91tINbFuKfznlAem9XqRVO20j000Uu', 'System Administrator', 'ADMIN'),
    ('driver01', '$2b$10$1lXCWhXf3Feiu/YMX4iuNO7vVquekw46EnHm6V85F0EmTcUEEhoXO', 'Alex Driver',          'DRIVER'),
    ('driver02', '$2b$10$NColAY3EZZR7vTTkCVePDu5R2p66OAETcknEiZv.v7zi.UEkv7XGG', 'Maria Driver',         'DRIVER');

-- Charging stations around Thessaloniki, GR
INSERT INTO charging_stations (name, address, latitude, longitude) VALUES
    ('Aristotelous Square Hub', 'Aristotelous Sq, Thessaloniki 546 23',   40.632540, 22.941050),
    ('White Tower Charger',     'Leoforos Nikis, Thessaloniki 546 21',    40.626490, 22.948160),
    ('Tsimiski Fast Charge',    'Tsimiski 100, Thessaloniki 546 22',      40.633210, 22.944870),
    ('Kalamaria Park & Charge', 'Plateia Skra, Kalamaria 551 32',         40.581820, 22.951300);

-- Connectors per station
INSERT INTO connectors (type, power_kw, station_id) VALUES
    ('TYPE2',   22.0, 1),
    ('CCS',     50.0, 1),
    ('CCS',    150.0, 2),
    ('CHADEMO', 50.0, 2),
    ('TYPE2',   11.0, 3),
    ('CCS',     50.0, 3),
    ('TESLA',  120.0, 4),
    ('TYPE2',   22.0, 4);

-- One demo CONFIRMED booking for driver01 tomorrow 10:00-11:00 on connector 1.
INSERT INTO bookings (user_id, connector_id, booking_date, start_time, end_time, starts_at, ends_at, status, version, created_at)
SELECT u.id, 1,
       (CURRENT_DATE + 1),
       TIME '10:00', TIME '11:00',
       (CURRENT_DATE + 1) + TIME '10:00',
       (CURRENT_DATE + 1) + TIME '11:00',
       'CONFIRMED', 0, now()
FROM users u WHERE u.username = 'driver01';
