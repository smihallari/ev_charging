/*  
map.js: Leaflet setup, custom markers, sidebar  

   Station detail UX:
     - Clicking a pin or it's sidebar row opens a Leaflet POPUP anchored
       to the marker. The popup contains the station info and the list
       of connectors with a "Book a slot" button on each.
     - Choosing "Book a slot" closes the popup and opens the slot-picker
       modal 
     - The sidebar row click pans the map gently to centre the station
       in view  
 */

(function () {
    'use strict';

    let map;
    let markersById = new Map();
    let stationsCache = [];

    let currentFilter = 'all';  
    let currentSearch = '';  

    // Per-station free-slot availability for today, keyed by stationId.
    // Populated from a single GET /api/stations/free request amd refreshes
    // whenever the user creates or cancels a booking so the "Available"
    // filter stays accurate without polling.
    let availabilityByStationId = new Map();
 
    function buildMarkerIcon(station) {
        const offline = station.active === false ? ' data-status="offline"' : '';
        const html = `
            <div class="station-marker"${offline} data-id="${station.id}">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                     stroke="currentColor" stroke-width="2.5"
                     stroke-linecap="round" stroke-linejoin="round">
                    <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
                </svg>
            </div>`;
        return L.divIcon({
            html,
            className: 'station-marker-wrapper',
            iconSize:    [36, 36],
            iconAnchor:  [18, 18],
            popupAnchor: [0, -20],
        });
    }
 
    function renderSidebar(stations) {
        const list = document.getElementById('station-list');
        if (!list) return;
        if (!stations.length) {
            list.innerHTML = `
                <div class="px-6 py-12 text-center text-sm text-[color:var(--text-tertiary)]">
                    No stations match your filter.
                </div>`;
            return;
        }
        list.innerHTML = stations.map(s => `
            <div class="station-row" data-station-id="${s.id}" data-active-station="${s.active}">
                <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0 flex-1">
                        <div class="text-sm font-medium text-[color:var(--text-primary)] truncate">
                            ${UI.escapeHtml(s.name)}
                            ${s.active ? '' : '<span class="pill pill-cancelled ml-1" style="text-transform:none;font-size:9px;padding:1px 6px">Offline</span>'}
                        </div>
                        <div class="text-xs text-[color:var(--text-tertiary)] mt-0.5 truncate">
                            ${UI.escapeHtml(s.address)}
                        </div>
                    </div>
                    <div class="shrink-0 flex items-center gap-1.5 text-[10px] font-mono text-[color:var(--accent)]">
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none"
                             stroke="currentColor" stroke-width="3"
                             stroke-linecap="round" stroke-linejoin="round">
                            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
                        </svg>
                        ${s.connectorCount}
                    </div>
                </div>
                <div class="mt-2 flex items-center gap-3 text-[10px] font-mono text-[color:var(--text-tertiary)]">
                    <span>${s.latitude.toFixed(4)}, ${s.longitude.toFixed(4)}</span>
                </div>
            </div>
        `).join('');

        // Wire row clicks to pan + open popup.
        list.querySelectorAll('.station-row').forEach(row => {
            row.addEventListener('click', () => {
                const id = Number(row.dataset.stationId);
                focusStation(id);
                openStationPopup(id);
            });
        });
    }
 
    function focusStation(id) {
        const s = stationsCache.find(x => x.id === id);
        if (!s) return;
        map.panTo([s.latitude, s.longitude], { animate: true, duration: 0.4 });

        document.querySelectorAll('.station-row').forEach(row => {
            row.setAttribute('data-active',
                Number(row.dataset.stationId) === id ? 'true' : 'false');
        });
    }

    // Build the HTML body of a stations Leaflet popup. Buttons are wired AFTER the popup is
    // opened (we listen for Leaflet's 'popupopen' event in init()).

    function buildPopupHtml(station) {
        const offlineBanner = station.active ? '' : `
            <div class="ev-popup-offline">
                Offline — bookings disabled
            </div>`;

        const connectorRows = !station.connectors.length
            ? `<div class="ev-popup-empty">No connectors at this station.</div>`
            : station.connectors.map(c => `
                <div class="ev-popup-connector">
                    <div class="ev-popup-connector-info">
                        <div class="ev-popup-connector-type">${c.type}</div>
                        <div class="ev-popup-connector-meta">
                            #${c.id}${c.powerKw ? ` · ${c.powerKw} kW` : ''}
                        </div>
                    </div>
                    <button class="ev-popup-book"
                            data-connector-id="${c.id}"
                            ${station.active ? '' : 'disabled'}>
                        ${station.active ? 'Book a slot' : 'Offline'}
                    </button>
                </div>
            `).join('');

        return `
            <div class="ev-popup">
                <div class="ev-popup-eyebrow">Charging Station</div>
                <div class="ev-popup-title">${UI.escapeHtml(station.name)}</div>
                <div class="ev-popup-address">${UI.escapeHtml(station.address)}</div>
                <div class="ev-popup-coords">
                    ${station.latitude.toFixed(4)}, ${station.longitude.toFixed(4)}
                </div>
                ${offlineBanner}
                <div class="ev-popup-section-label">Connectors</div>
                <div class="ev-popup-connectors">
                    ${connectorRows}
                </div>
            </div>`;
    }
 
    function openStationPopup(id) {
        const marker = markersById.get(id);
        if (marker) marker.openPopup();
    }
 
    async function openSlotPicker(connectorId, station) {
        const modal = document.getElementById('slot-modal');
        if (!modal) return;
        const dateInput = modal.querySelector('[data-field="date"]');
        const slotsContainer = modal.querySelector('[data-field="slots"]');
        const stationLabel = modal.querySelector('[data-field="station"]');
        const connectorLabel = modal.querySelector('[data-field="connector"]');

        stationLabel.textContent = station.name;
        connectorLabel.textContent = `Connector #${connectorId}`;

        // Default to today, forbid past dates with min=. Use the local
        // today (not toISOString(), which is UTC) so users east of UTC
        // late at night see TODAY's slots, not yesterday's.
        const todayISO = UI.localTodayISO();
        dateInput.value = todayISO;
        dateInput.min   = todayISO;

        const loadSlots = async () => {
            slotsContainer.innerHTML = `
                <div class="text-center py-8 text-sm text-[color:var(--text-tertiary)]">
                    Loading slots…
                </div>`;
            try {
                const slots = await API.listSlots(connectorId, dateInput.value);
                if (!slots.length) {
                    slotsContainer.innerHTML = `
                        <div class="text-center py-8 text-sm text-[color:var(--text-tertiary)]">
                            No slots available for this date.
                        </div>`;
                    return;
                }
                slotsContainer.innerHTML = slots.map(slot => {
                    // Two flavours of unavailable: 'taken' (booked by someone)
                    // and 'past' (the slot start is earlier than now()).  
                    const label = slot.available
                        ? 'Free'
                        : (slot.reason === 'past' ? 'Past' : 'Booked');
                    const pillClass = slot.available
                        ? 'pill-active'
                        : (slot.reason === 'past' ? 'pill-past' : 'pill-busy');
                    return `
                    <button class="card w-full flex items-center justify-between
                        ${slot.available ? 'hover:border-[color:var(--accent)] cursor-pointer' : 'opacity-50 cursor-not-allowed'}"
                        ${slot.available ? '' : 'disabled'}
                        data-slot-id="${slot.id}"
                        data-start="${slot.startTime}"
                        data-end="${slot.endTime}"
                        data-date="${slot.date}">
                        <div class="flex items-center gap-3">
                            <div class="font-mono text-sm">
                                ${slot.startTime} <span class="text-[color:var(--text-tertiary)]">→</span> ${slot.endTime}
                            </div>
                        </div>
                        <span class="pill ${pillClass}">
                            ${label}
                        </span>
                    </button>`;
                }).join('');

                slotsContainer.querySelectorAll('button[data-slot-id]').forEach(b => {
                    b.addEventListener('click', async () => {
                        try {
                            await API.createBooking({
                                connectorId,
                                date:      b.dataset.date,
                                startTime: b.dataset.start,
                                endTime:   b.dataset.end,
                            });
                            UI.closeModal('slot-modal');
                            UI.toast('Booking created'); 
                            refreshAvailability().then(applyFilters);
                        } catch (e) { 
                            const msg = e.status === 409
                                ? 'Slot was just taken. Please pick another.'
                                : (e.body?.message || 'Could not create booking');
                            UI.toast(msg, 'error');
                            await loadSlots();
                        }
                    });
                });
            } catch (e) {
                slotsContainer.innerHTML = `
                    <div class="text-center py-8 text-sm text-[color:var(--danger)]">
                        Failed to load slots.
                    </div>`;
            }
        };

        dateInput.onchange = loadSlots;
        await loadSlots();
        UI.openModal('slot-modal');
    }

    // Decide wheather a station passes the current filter + search:
    //  - "all":       any station passes the filter step
    //  - "available": admin-active AND has at least one connector with a bookable free slot today 

    function isVisible(station) { 
        if (currentFilter === 'available') {
            if (!station.active) return false;
            const av = availabilityByStationId.get(station.id); 
            if (!av || !av.hasFreeConnector) return false;
        } 
        if (currentSearch) {
            const q = currentSearch.toLowerCase();
            const haystack = (station.name + ' ' + station.address).toLowerCase();
            if (!haystack.includes(q)) return false;
        }
        return true;
    }
 
    async function refreshAvailability() {
        try {
            const todayISO = UI.localTodayISO();
            const rows = await API.listStationAvailability(todayISO);
            availabilityByStationId = new Map(
                rows.map(r => [r.stationId, r])
            );
        } catch (e) { 
            console.error('Availability fetch failed:', e);
            availabilityByStationId = new Map();
        }
    }
 
    function applyFilters() {
        const visible = stationsCache.filter(isVisible);
        renderSidebar(visible);
 
        for (const s of stationsCache) {
            const marker = markersById.get(s.id);
            if (!marker) continue;
            const shouldShow = visible.some(v => v.id === s.id);
            if (shouldShow && !map.hasLayer(marker)) marker.addTo(map);
            else if (!shouldShow && map.hasLayer(marker)) map.removeLayer(marker);
        }
    }
 
    async function init() { 
        map = L.map('map', { zoomControl: false }).setView(
            window.APP_CONFIG.MAP_DEFAULT_CENTER,
            window.APP_CONFIG.MAP_DEFAULT_ZOOM
        );

        L.control.zoom({ position: 'bottomright' }).addTo(map);

        // attribution required by openstreetmap included
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors',
            maxZoom: 19,
        }).addTo(map);
 
        try {
            stationsCache = await API.listStations();
        } catch (e) {
            UI.toast('Failed to load stations', 'error');
            stationsCache = [];
        }
 
        const availabilityPromise = refreshAvailability();

        // Create one marker per station up front, applyFilters() then
        // controls visibility on the map by add/remove  
        stationsCache.forEach(s => {
            const marker = L.marker([s.latitude, s.longitude], {
                icon: buildMarkerIcon(s),
                opacity: s.active === false ? 0.55 : 1,
            });

            // Bind the popup only once at marker creation, because leaflet's clickhandler then toggles it open/closed so if we
            // also called openPopup() in our click handler, the two
            // handlers race and on the second click the popup opens and immediately closes.
            marker.bindPopup(buildPopupHtml(s), {
                className: 'ev-popup-wrapper',
                maxWidth:  320,
                minWidth:  280,
                closeButton: true,
                autoPan: true,
                autoPanPadding: [20, 20],
            });
 
            marker.on('click', () => focusStation(s.id));

            markersById.set(s.id, marker);
        });

        // re-apply filters as the user types
        const searchInput = document.getElementById('station-search');
        if (searchInput) {
            searchInput.addEventListener('input', () => {
                currentSearch = searchInput.value.trim();
                applyFilters();
            });
        }
 
        document.querySelectorAll('.filter-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.filter-chip').forEach(b =>
                    b.setAttribute('data-active',
                        b === btn ? 'true' : 'false'));
                currentFilter = btn.dataset.filter || 'all';
                applyFilters();
            });
        });
 
        await availabilityPromise;
        applyFilters();
 
        map.on('popupopen', (e) => {
            const popupEl = e.popup.getElement();
            if (!popupEl) return;
            popupEl.querySelectorAll('.ev-popup-book').forEach(btn => {
                if (btn.disabled) return;
                btn.addEventListener('click', () => {
                    const connectorId = Number(btn.dataset.connectorId); 
                    const station = stationsCache.find(s =>
                        s.connectors.some(c => c.id === connectorId));
                    if (!station) return;
                    map.closePopup();
                    openSlotPicker(connectorId, station);
                });
            });
        });
    }

    window.MapView = { init, focusStation };
})();
