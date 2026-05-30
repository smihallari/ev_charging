/*
   api.js wired to the Spring Boot backend.
*/

(function () {
    'use strict';

    const BASE = window.APP_CONFIG.API_BASE_URL; 
    const TOKEN_KEY = window.APP_CONFIG.TOKEN_STORAGE_KEY;

    // Get the JWT from localStorage or null. 
    function token() { return localStorage.getItem(TOKEN_KEY); }
 
    // Adds the Authorization header if a token exists, parses JSON responses, 
    // throws { status, body } so callers can distinguish 401 / 403 / 409. 

    async function request(method, path, body) {
        const headers = { 'Content-Type': 'application/json' };
        const t = token();
        if (t) headers.Authorization = `Bearer ${t}`;

        const res = await fetch(BASE + path, {
            method,
            headers,
            body: body ? JSON.stringify(body) : undefined,
        });
 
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
 
    // Backend BookingResponse → view-facing booking.  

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
 
    // Build the hourly slot grid for a connector on a given date. 
    async function buildSlotsForDay(connectorId, date) {
        const occupied = await request(
            'GET',
            `/api/connectors/${connectorId}/availability?date=${encodeURIComponent(date)}`
        );

        const cfg = window.APP_CONFIG;
        const slots = [];
        const now = new Date();
        // Compare against LOCAL today, not toISOString() which is UTC.
        // Fixed this after testing because for users in non-UTC timezones late at night the UTC date and
        // the local date can differ which makes isToday=false on a same-day picker and mess up the past-slot filtering 
        const isToday = date === UI.localTodayISO();
        const nowMinutes = now.getHours() * 60 + now.getMinutes();

        for (let h = cfg.SLOT_DAY_START_HOUR;
             h + cfg.SLOT_LENGTH_HOURS <= cfg.SLOT_DAY_END_HOUR;
             h += cfg.SLOT_LENGTH_HOURS) {

            const startTime = `${String(h).padStart(2, '0')}:00`;
            const endTime   = `${String(h + cfg.SLOT_LENGTH_HOURS).padStart(2, '0')}:00`;
            const slotStartMin = h * 60;
            const slotEndMin   = (h + cfg.SLOT_LENGTH_HOURS) * 60;
 
            const taken = occupied.some(o => {
                const [oh, om] = o.startTime.split(':').map(Number);
                const [eh, em] = o.endTime.split(':').map(Number);
                const oStart = oh * 60 + om;
                const oEnd   = eh * 60 + em;
                return oStart < slotEndMin && oEnd > slotStartMin;
            });

            const inPast = isToday && slotStartMin <= nowMinutes;
 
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
 
    window.API = {

        // Auth  

        login: async (username, password) => {
            const r = await request('POST', '/api/auth/login', { username, password });
            return {
                token: r.token,
                expiresAt: r.expiresAt,
                user: { username: r.username, role: r.role },
            };
        },

        //  Self-registration always creates a DRIVER on the backend
        register: async (username, password, fullName) => {
            const r = await request('POST', '/api/auth/register',
                { username, password, fullName });
            return {
                token: r.token,
                expiresAt: r.expiresAt,
                user: { username: r.username, role: r.role },
            };
        },
 
        listStations: async () => {
            const stations = await request('GET', '/api/stations');
            return stations.map(adaptStation);
        },
 
        // Per-station availability summary for a date 
        listStationAvailability: async (date) =>
            request('GET', `/api/stations/free?date=${encodeURIComponent(date)}`),
 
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

        // Connectors 

        createConnector: async ({ type, powerKw, stationId }) =>
            request('POST', '/api/connectors', { type, powerKw, stationId }),

        updateConnector: async (id, { type, powerKw, stationId }) =>
            request('PUT', `/api/connectors/${id}`, { type, powerKw, stationId }),

        deleteConnector: async (id) =>
            request('DELETE', `/api/connectors/${id}`),

        // Slots 
 
        listSlots: async (connectorId, date) =>
            buildSlotsForDay(connectorId, date),

        // Bookings 

        // POST /api/bookings. Backend may reject with:
        // 400 fora past slot / end before start / station inactive
        // 409 overlap for application pre-check 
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

        // ADMIN-only: every booking in the system.
        listAllBookings: async () => {
            const bookings = await request('GET', '/api/bookings');
            return bookings.map(adaptBooking);
        },

        cancelBooking: async (id) =>
            request('DELETE', `/api/bookings/${id}`),

        // Hard delete ADMIN only
        purgeBooking: async (id) =>
            request('DELETE', `/api/bookings/${id}/purge`),
 
        _request: request,
    };
})();
