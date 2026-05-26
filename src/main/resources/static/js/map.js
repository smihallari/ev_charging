/* ============================================================================
   map.js — Leaflet setup, custom markers, sidebar ↔ map sync

   Station detail UX:
     - Clicking a pin (or its sidebar row) opens a Leaflet POPUP anchored
       to the marker. The popup contains the station info and the list
       of connectors with a "Book a slot" button on each.
     - Choosing "Book a slot" closes the popup and opens the slot-picker
       modal (heavier interaction → dedicated modal makes sense).
     - The sidebar row click pans the map gently to centre the station
       in view, but does NOT aggressively zoom in.
   ============================================================================ */

(function () {
    'use strict';

    let map;
    let markersById = new Map();
    let stationsCache = [];

    // Filter / search state. The full list is in stationsCache; we
    // recompute the visible subset on every input change.
    let currentFilter = 'all';   // 'all' | 'available'
    let currentSearch = '';      // free-text, case-insensitive

    // Per-station free-slot availability for today, keyed by stationId.
    // Populated from a single GET /api/stations/free request — replaces
    // the previous N+1 client-side fan-out across connectors. Refreshed
    // whenever the user creates or cancels a booking so the "Available"
    // filter stays accurate without polling.
    let availabilityByStationId = new Map();

    /**
     * Build the custom divIcon HTML for a station marker. Uses an inline
     * SVG of a bolt — keeps the marker self-contained and resolution-
     * independent. Offline stations get a muted treatment so admins can
     * see what they've taken offline at a glance.
     */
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

    /**
     * Render the station list in the sidebar. Each row is clickable;
     * data-station-id ties it back to the map.
     */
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

        // Wire row clicks → pan + open popup.
        list.querySelectorAll('.station-row').forEach(row => {
            row.addEventListener('click', () => {
                const id = Number(row.dataset.stationId);
                focusStation(id);
                openStationPopup(id);
            });
        });
    }

    /**
     * Centre the map on a station without changing zoom (avoids the
     * "zoom rush" effect). Also visually marks the matching sidebar row.
     */
    function focusStation(id) {
        const s = stationsCache.find(x => x.id === id);
        if (!s) return;
        map.panTo([s.latitude, s.longitude], { animate: true, duration: 0.4 });

        document.querySelectorAll('.station-row').forEach(row => {
            row.setAttribute('data-active',
                Number(row.dataset.stationId) === id ? 'true' : 'false');
        });
    }

    /**
     * Build the HTML body of a station's Leaflet popup. Includes name,
     * address, coords, optional offline banner, and a per-connector row
     * with a "Book a slot" button. Buttons are wired AFTER the popup is
     * opened (we listen for Leaflet's 'popupopen' event in init()).
     */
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

    /**
     * Open the station's Leaflet popup. The popup is already bound to
     * the marker at creation time (so Leaflet's own click toggle works),
     * so this is just openPopup() — used by the sidebar row click path.
     */
    function openStationPopup(id) {
        const marker = markersById.get(id);
        if (marker) marker.openPopup();
    }

    /**
     * Slot picker modal: shows the available slots for a connector on a
     * selected date. Bookings are created from here.
     */
    async function openSlotPicker(connectorId, station) {
        const modal = document.getElementById('slot-modal');
        if (!modal) return;
        const dateInput = modal.querySelector('[data-field="date"]');
        const slotsContainer = modal.querySelector('[data-field="slots"]');
        const stationLabel = modal.querySelector('[data-field="station"]');
        const connectorLabel = modal.querySelector('[data-field="connector"]');

        stationLabel.textContent = station.name;
        connectorLabel.textContent = `Connector #${connectorId}`;

        // Default to today; forbid past dates with min=. Use the local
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
                    // and 'past' (the slot start is earlier than now()). Label
                    // them differently so the user understands which is which.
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
                            // The just-booked slot could change which
                            // connectors (and therefore which stations)
                            // show up under "Available". Refresh and
                            // re-apply so the sidebar / map stay accurate.
                            refreshAvailability().then(applyFilters);
                        } catch (e) {
                            // 409 from the backend's overlap guard surfaces here.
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

    /**
     * Decide whether a station passes the current filter + search.
     *   - "all":       any station passes the filter step
     *   - "available": admin-active AND has at least one connector with a
     *                  bookable free slot today, per the single-shot
     *                  /api/stations/free aggregation
     * Search is a case-insensitive substring match against name + address.
     */
    function isVisible(station) {
        // Filter step
        if (currentFilter === 'available') {
            if (!station.active) return false;
            const av = availabilityByStationId.get(station.id);
            // Fail closed: if we don't have data yet (e.g. the fetch
            // failed), don't show the station under "Available".
            if (!av || !av.hasFreeConnector) return false;
        }
        // Search step
        if (currentSearch) {
            const q = currentSearch.toLowerCase();
            const haystack = (station.name + ' ' + station.address).toLowerCase();
            if (!haystack.includes(q)) return false;
        }
        return true;
    }

    /**
     * Refresh the per-station availability cache from the backend's
     * single-shot aggregation endpoint. Called once on page load and
     * again after each booking create / cancel so the "Available"
     * filter stays accurate.
     */
    async function refreshAvailability() {
        try {
            const todayISO = UI.localTodayISO();
            const rows = await API.listStationAvailability(todayISO);
            availabilityByStationId = new Map(
                rows.map(r => [r.stationId, r])
            );
        } catch (e) {
            // Soft-fail in the UI — the filter just hides everything until
            // a retry — but log to the console so a failure during dev is
            // obvious instead of silently showing "No stations match".
            console.error('Availability fetch failed:', e);
            availabilityByStationId = new Map();
        }
    }

    /**
     * Recompute the visible set and update both the sidebar list and the
     * map markers. Keeping the two in sync matters: a user filtering for
     * "Available" expects the map pins to drop in step with the list.
     */
    function applyFilters() {
        const visible = stationsCache.filter(isVisible);
        renderSidebar(visible);

        // Show / hide markers without recreating them (cheap and preserves
        // any open popup if its station is still visible).
        for (const s of stationsCache) {
            const marker = markersById.get(s.id);
            if (!marker) continue;
            const shouldShow = visible.some(v => v.id === s.id);
            if (shouldShow && !map.hasLayer(marker)) marker.addTo(map);
            else if (!shouldShow && map.hasLayer(marker)) map.removeLayer(marker);
        }
    }

    /**
     * One-shot bootstrap. Called once on DOMContentLoaded by map.html.
     */
    async function init() {
        // Create the map. Disable zoom-control so we can position our own.
        map = L.map('map', { zoomControl: false }).setView(
            window.APP_CONFIG.MAP_DEFAULT_CENTER,
            window.APP_CONFIG.MAP_DEFAULT_ZOOM
        );

        L.control.zoom({ position: 'bottomright' }).addTo(map);

        // OpenStreetMap raster tiles — free, attribution-required.
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors',
            maxZoom: 19,
        }).addTo(map);

        // Load stations and render in both list and map.
        try {
            stationsCache = await API.listStations();
        } catch (e) {
            UI.toast('Failed to load stations', 'error');
            stationsCache = [];
        }

        // Kick off the availability fetch in parallel with marker setup;
        // the filter only needs it when the user actually clicks "Available".
        const availabilityPromise = refreshAvailability();

        // Create one marker per station up front. applyFilters() then
        // controls visibility on the map by add/remove rather than by
        // tearing markers down and rebuilding them.
        stationsCache.forEach(s => {
            const marker = L.marker([s.latitude, s.longitude], {
                icon: buildMarkerIcon(s),
                opacity: s.active === false ? 0.55 : 1,
            });

            // Bind the popup ONCE at marker creation. Leaflet's own
            // marker-click handler then toggles it open/closed — if we
            // also call openPopup() in our click handler, the two
            // handlers race and on the second click the popup opens
            // then immediately closes.
            marker.bindPopup(buildPopupHtml(s), {
                className: 'ev-popup-wrapper',
                maxWidth:  320,
                minWidth:  280,
                closeButton: true,
                autoPan: true,
                autoPanPadding: [20, 20],
            });

            // Our click handler now only does the "side-effect" stuff
            // (pan the map, highlight the sidebar row). The popup
            // itself is opened by Leaflet's built-in click behaviour.
            marker.on('click', () => focusStation(s.id));

            markersById.set(s.id, marker);
        });

        // Wire the search input → re-apply filters as the user types.
        const searchInput = document.getElementById('station-search');
        if (searchInput) {
            searchInput.addEventListener('input', () => {
                currentSearch = searchInput.value.trim();
                applyFilters();
            });
        }

        // Wire the filter chips. Active state is reflected on the
        // button itself via data-active, which the CSS picks up.
        document.querySelectorAll('.filter-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.filter-chip').forEach(b =>
                    b.setAttribute('data-active',
                        b === btn ? 'true' : 'false'));
                currentFilter = btn.dataset.filter || 'all';
                applyFilters();
            });
        });

        // Initial render — also adds the markers to the map.
        // Wait for availability so the Available filter is correct on
        // first click. The fetch ran in parallel with marker setup above,
        // so this usually resolves instantly.
        await availabilityPromise;
        applyFilters();

        // ── Popup → slot picker wiring ──────────────────────────────
        // When ANY station popup opens, attach click handlers to its
        // "Book a slot" buttons. Done at the map level (not per marker)
        // so we don't multiply listeners across rebinds.
        map.on('popupopen', (e) => {
            const popupEl = e.popup.getElement();
            if (!popupEl) return;
            popupEl.querySelectorAll('.ev-popup-book').forEach(btn => {
                if (btn.disabled) return;
                btn.addEventListener('click', () => {
                    const connectorId = Number(btn.dataset.connectorId);
                    // Find which station owns this connector.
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
