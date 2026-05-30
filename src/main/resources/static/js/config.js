/* 
    client-side configuration
*/

window.APP_CONFIG = Object.freeze({
 
    API_BASE_URL: '',

    // Map defaults to Thessaloniki centre, zoomed to city level
    MAP_DEFAULT_CENTER: [40.6401, 22.9444],
    MAP_DEFAULT_ZOOM:   13,
 
    TOKEN_STORAGE_KEY: 'ev-booking-token',
    USER_STORAGE_KEY:  'ev-booking-user',
 
    SLOT_DAY_START_HOUR: 8,   // 08:00
    SLOT_DAY_END_HOUR:   22,  // 22:00 (last slot is 21:00–22:00)
    SLOT_LENGTH_HOURS:   1,
});
