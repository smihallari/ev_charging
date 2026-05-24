/* ============================================================================
   config.js — client-side configuration

   Resolved at script load. Same-origin in production (client served
   from the same Spring Boot host); set to '' so paths like '/api/...'
   resolve against window.location.origin.

   The matching server-side principle is the externalised configuration
   in application.properties (DATABASE_URL / JWT_SECRET / etc.).
   ============================================================================ */

window.APP_CONFIG = Object.freeze({

    // Empty string = same origin. The backend (Spring Boot) serves the
    // static client and the /api endpoints from the same host, so we never
    // need to specify a different origin. Avoids all CORS issues.
    API_BASE_URL: '',

    // Map defaults — Thessaloniki centre, zoomed to city level.
    MAP_DEFAULT_CENTER: [40.6401, 22.9444],
    MAP_DEFAULT_ZOOM:   13,

    // Token storage key in localStorage. Centralised so auth.js / api.js
    // never use a string literal that could drift.
    TOKEN_STORAGE_KEY: 'ev-booking-token',
    USER_STORAGE_KEY:  'ev-booking-user',

    // Slot generation: how the slot picker carves up a day. The backend
    // returns OCCUPIED windows; we generate hourly candidate slots from
    // SLOT_DAY_START to SLOT_DAY_END and mark any that overlap an
    // occupied window as taken.
    SLOT_DAY_START_HOUR: 8,   // 08:00
    SLOT_DAY_END_HOUR:   22,  // 22:00 (last slot is 21:00–22:00)
    SLOT_LENGTH_HOURS:   1,
});
