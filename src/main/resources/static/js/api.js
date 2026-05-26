/* ============================================================================
   api.js — thin fetch wrapper, now wired to the real Spring Boot backend.

   Public method names are preserved (listStations, getStation, listSlots,
   listMyBookings, createBooking, cancelBooking, login, register, ...) so
   the views (map.js, bookings.js, admin.js) don't change.

   Backend response shapes differ from the mocks used during static design;
   this layer adapts them. View-facing shape (the contract this file
   produces) is documented at each method.
   ============================================================================ */

(function () {
    'use strict';

    const BASE = window.APP_CONFIG.API_BASE_URL;       // '' = same origin
    const TOKEN_KEY = window.APP_CONFIG.TOKEN_STORAGE_KEY;

    /** Get the JWT from localStorage, or null. */
    function token() { return localStorage.getItem(TOKEN_KEY); }

    /**
     * Generic fetch wrapper. Adds the Authorization header if a token
     * exists, parses JSON responses, throws a structured error on 4xx/5xx.
     * Throws { status, body } so callers can distinguish 401 / 403 / 409.
     */
    async function request(method, path, body) {
        const headers = { 'Content-Type': 'application/json' };
        const t = token();
        if (t) headers.Authorization = `Bearer ${t}`;

        const res = await fetch(BASE + path, {
            method,
            headers,
            body: body ? JSON.stringify(body) : undefined,
        });

        // Some endpoints (DELETE) return 204 No Content with no body.
        const text = await res.text();
        const data = text ? (() => { try { return JSON.parse(text); } catch { return null; } })() : null;

        if (!res.ok) {
            const err = new Error((data && data.message) || `${res.status} ${res.statusText}`);
            err.status = res.status;
            err.body = data;
            throw err;
        }
        return data;
    }

    // ------------------------------------------------------------------
    // Helpers — shape adapters
    // ------------------------------------------------------------------

    /**
     * Backend StationResponse → view-facing station.
     *   - View expects `connectorCount` (number) for the sidebar pill.
     *   - View expects `active` to know whether to grey out the marker.
     *   - We pass `connectors` through so a single list call is enough to
     *     populate the detail modal without a second fetch.
     */
    function adaptStation(s) {
        return {
            id: s.id,
            name: s.name,
            address: s.address,
            latitude: s.latitude,
            longitude: s.longitude,
            active: s.active,
            connectorCount: (s.connectors || []).length,
            // Pass the connector list through under its existing key so
            // the detail modal can use it without an extra round-trip.
            connectors: (s.connectors || []).map(adaptConnector),
        };
    }

    function adaptConnector(c) {
        return {
            id: c.id,
            type: c.type,
            powerKw: c.powerKw,
            stationId: c.stationId,
        };
    }

    /**
     * Backend BookingResponse → view-facing booking.
     * Backend ships flat fields; the views (bookings.js, admin.js) read
     * the nested shape they were originally built against.
     *
     * Status is also normalised: the views were written when the mock
     * used 'ACTIVE'. The backend uses 'CONFIRMED' for the same concept.
     * We map CONFIRMED → ACTIVE on the way in so the existing views
     * (and their CSS pill classes) keep working unchanged.
     */
    function adaptBooking(b) {
        return {
            id: b.id,
            username: b.username,
            station:   { id: b.stationId,   name: b.stationName },
            connector: { id: b.connectorId, type: b.connectorType },
            date: b.date,
            startTime: b.startTime,
            endTime: b.endTime,
            status: b.status === 'CONFIRMED' ? 'ACTIVE' : b.status,
        };
    }

    /**
     * Build the hourly slot grid for a connector on a given date.
     *
     * The backend exposes only OCCUPIED windows (GET /api/connectors/{id}/availability)
     * so the client is responsible for synthesising the candidate slots
     * and marking each as available or not. Range + step come from config.
     * Past slots (same day, already started) are also marked unavailable.
     */
    async function buildSlotsForDay(connectorId, date) {
        const occupied = await request(
            'GET',
            `/api/connectors/${connectorId}/availability?date=${encodeURIComponent(date)}`
        );

        const cfg = window.APP_CONFIG;
        const slots = [];
        const now = new Date();
        // Compare against LOCAL today, not toISOString() which is UTC.
        // For users in non-UTC timezones late at night, the UTC date and
        // the local date can differ, which used to make isToday=false on
        // a same-day picker and skip the past-slot filtering below.
        const isToday = date === UI.localTodayISO();
        const nowMinutes = now.getHours() * 60 + now.getMinutes();

        for (let h = cfg.SLOT_DAY_START_HOUR;
             h + cfg.SLOT_LENGTH_HOURS <= cfg.SLOT_DAY_END_HOUR;
             h += cfg.SLOT_LENGTH_HOURS) {

            const startTime = `${String(h).padStart(2, '0')}:00`;
            const endTime   = `${String(h + cfg.SLOT_LENGTH_HOURS).padStart(2, '0')}:00`;
            const slotStartMin = h * 60;
            const slotEndMin   = (h + cfg.SLOT_LENGTH_HOURS) * 60;

            // Half-open overlap: occupied [os,oe) overlaps slot [s,e) iff os<e AND oe>s.
            const taken = occupied.some(o => {
                const [oh, om] = o.startTime.split(':').map(Number);
                const [eh, em] = o.endTime.split(':').map(Number);
                const oStart = oh * 60 + om;
                const oEnd   = eh * 60 + em;
                return oStart < slotEndMin && oEnd > slotStartMin;
            });

            const inPast = isToday && slotStartMin <= nowMinutes;

            // Single string so the renderer can produce a meaningful label
            // ('Booked' vs 'Past') instead of lumping both into 'unavailable'.
            // 'taken' wins over 'past' if both apply (rare edge case where a
            // booking starts after now() but the slot itself is in the past).
            let reason = null;
            if (taken)       reason = 'taken';
            else if (inPast) reason = 'past';

            slots.push({
                id: `${connectorId}-${date}-${startTime}`,
                connectorId,
                date,
                startTime,
                endTime,
                available: !taken && !inPast,
                reason,
            });
        }
        return slots;
    }

    // ------------------------------------------------------------------
    // Public API — names preserved from the mock layer
    // ------------------------------------------------------------------

    window.API = {

        // ── Auth ───────────────────────────────────────────────────────

        /**
         * Backend AuthResponse is flat: {token, tokenType, username, role, expiresAt}.
         * Re-package it into the {token, expiresAt, user:{username, role}}
         * shape the rest of the client (auth.js) was built to consume.
         */
        login: async (username, password) => {
            const r = await request('POST', '/api/auth/login', { username, password });
            return {
                token: r.token,
                expiresAt: r.expiresAt,
                user: { username: r.username, role: r.role },
            };
        },

        /**
         * Self-registration always creates a DRIVER on the backend. The
         * register page collects fullName (not email — the backend has no
         * email column).
         */
        register: async (username, password, fullName) => {
            const r = await request('POST', '/api/auth/register',
                { username, password, fullName });
            return {
                token: r.token,
                expiresAt: r.expiresAt,
                user: { username: r.username, role: r.role },
            };
        },

        // ── Stations ───────────────────────────────────────────────────

        listStations: async () => {
            const stations = await request('GET', '/api/stations');
            return stations.map(adaptStation);
        },

        /**
         * Per-station availability summary for a date, in one round trip.
         * Backend resolves the full overlap calculation in a single SQL
         * query (see GET /api/stations/free in ChargingStationController),
         * replacing what would otherwise be one /availability request per
         * connector. The result shape is:
         *   [{ stationId, freeConnectorCount, hasFreeConnector }, ...]
         * — only admin-active stations appear; offline stations are dropped
         * server-side because "available" already implies admin-active.
         */
        listStationAvailability: async (date) =>
            request('GET', `/api/stations/free?date=${encodeURIComponent(date)}`),

        /**
         * The backend has GET /api/stations/{id} but it returns the same
         * shape the list endpoint already provides per-element (connectors
         * included). To avoid a second round-trip we look it up from the
         * cached list when possible, falling back to the per-id endpoint.
         */
        getStation: async (id) => {
            const s = await request('GET', `/api/stations/${id}`);
            return adaptStation(s);
        },

        createStation: async ({ name, address, latitude, longitude }) => {
            const s = await request('POST', '/api/stations',
                { name, address, latitude, longitude });
            return adaptStation(s);
        },

        updateStation: async (id, { name, address, latitude, longitude }) => {
            const s = await request('PUT', `/api/stations/${id}`,
                { name, address, latitude, longitude });
            return adaptStation(s);
        },

        deleteStation: async (id) => request('DELETE', `/api/stations/${id}`),

        setStationAvailability: async (id, active) => {
            const s = await request('PATCH',
                `/api/stations/${id}/availability`, { active });
            return adaptStation(s);
        },

        // ── Connectors ─────────────────────────────────────────────────

        createConnector: async ({ type, powerKw, stationId }) =>
            request('POST', '/api/connectors', { type, powerKw, stationId }),

        updateConnector: async (id, { type, powerKw, stationId }) =>
            request('PUT', `/api/connectors/${id}`, { type, powerKw, stationId }),

        deleteConnector: async (id) =>
            request('DELETE', `/api/connectors/${id}`),

        // ── Slots ──────────────────────────────────────────────────────

        /**
         * Synthesised on the client from the backend's occupied-windows
         * endpoint. See buildSlotsForDay() for the logic.
         */
        listSlots: async (connectorId, date) =>
            buildSlotsForDay(connectorId, date),

        // ── Bookings ───────────────────────────────────────────────────

        /**
         * POST /api/bookings. Backend may reject with:
         *   400 — past slot / end before start / station inactive
         *   409 — overlap (application pre-check or DB exclusion)
         * Both surface as a structured error from request().
         */
        createBooking: async ({ connectorId, date, startTime, endTime }) => {
            const b = await request('POST', '/api/bookings',
                { connectorId, date, startTime, endTime });
            return adaptBooking(b);
        },

        updateBooking: async (id, { date, startTime, endTime }) => {
            const b = await request('PUT', `/api/bookings/${id}`,
                { date, startTime, endTime });
            return adaptBooking(b);
        },

        listMyBookings: async () => {
            const bookings = await request('GET', '/api/bookings/me');
            return bookings.map(adaptBooking);
        },

        /** ADMIN-only: every booking in the system. */
        listAllBookings: async () => {
            const bookings = await request('GET', '/api/bookings');
            return bookings.map(adaptBooking);
        },

        /** Soft cancel (status → CANCELLED). Owner or admin. */
        cancelBooking: async (id) =>
            request('DELETE', `/api/bookings/${id}`),

        /** Hard delete. ADMIN only. */
        purgeBooking: async (id) =>
            request('DELETE', `/api/bookings/${id}/purge`),

        // Keep the raw wrapper exported for any one-off calls.
        _request: request,
    };
})();
