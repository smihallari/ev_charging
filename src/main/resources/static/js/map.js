/* ============================================================================
   map.js — Leaflet setup, custom markers, sidebar ↔ map sync

   Initialises the Leaflet map, fetches the station list from the API,
   drops a custom-styled marker for each, and wires the sidebar rows to
   the markers in both directions: clicking a row pans the map; clicking
   a marker highlights the row.
   ============================================================================ */

(function () {
    'use strict';

    let map;
    let markersById = new Map();
    let stationsCache = [];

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

        // Wire row clicks → pan + open detail
        list.querySelectorAll('.station-row').forEach(row => {
            row.addEventListener('click', () => {
                const id = Number(row.dataset.stationId);
                focusStation(id);
                openStationDetail(id);
            });
        });
    }

    /**
     * Pan / zoom the map to a station and visually mark the row active.
     */
    function focusStation(id) {
        const s = stationsCache.find(x => x.id === id);
        if (!s) return;
        map.flyTo([s.latitude, s.longitude], 16, { duration: 0.6 });

        document.querySelectorAll('.station-row').forEach(row => {
            row.setAttribute('data-active',
                Number(row.dataset.stationId) === id ? 'true' : 'false');
        });
    }

    /**
     * Populate the station-detail modal with the station's info and
     * open it. We already have the connectors from the list call, so
     * no extra fetch is needed.
     */
    async function openStationDetail(id) {
        const modal = document.getElementById('station-modal');
        if (!modal) return;
        const station = stationsCache.find(x => x.id === id);
        if (!station) {
            UI.toast('Could not load station details', 'error');
            return;
        }

        modal.querySelector('[data-field="name"]').textContent = station.name;
        modal.querySelector('[data-field="address"]').textContent = station.address;
        modal.querySelector('[data-field="coords"]').textContent =
            `${station.latitude.toFixed(4)}, ${station.longitude.toFixed(4)}`;

        const connectorList = modal.querySelector('[data-field="connectors"]');
        if (!station.connectors.length) {
            connectorList.innerHTML = `<div class="text-sm text-[color:var(--text-tertiary)] py-3">
                No connectors at this station.</div>`;
        } else {
            const offlineNote = station.active ? '' : `
                <div class="card mb-3" style="border-color: rgba(251, 191, 36, 0.4); background: var(--warning-soft);">
                    <div class="text-xs text-[color:var(--warning)]">
                        This station is currently offline. New bookings are disabled.
                    </div>
                </div>`;
            connectorList.innerHTML = offlineNote + station.connectors.map(c => `
                <div class="card flex items-center justify-between">
                    <div>
                        <div class="text-xs text-[color:var(--text-tertiary)] font-mono">
                            #${c.id}${c.powerKw ? ` · ${c.powerKw} kW` : ''}
                        </div>
                        <div class="text-sm font-medium mt-0.5">${c.type}</div>
                    </div>
                    <button class="btn-secondary text-xs"
                            data-connector-id="${c.id}"
                            ${station.active ? '' : 'disabled'}>
                        ${station.active ? 'View slots' : 'Offline'}
                    </button>
                </div>
            `).join('');

            // Wire connector → slot picker
            connectorList.querySelectorAll('[data-connector-id]').forEach(b => {
                if (b.disabled) return;
                b.addEventListener('click', () => {
                    UI.closeModal('station-modal');
                    openSlotPicker(Number(b.dataset.connectorId), station);
                });
            });
        }

        UI.openModal('station-modal');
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

        // Default to today; also forbid past dates with min=.
        const todayISO = new Date().toISOString().slice(0, 10);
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
                slotsContainer.innerHTML = slots.map(slot => `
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
                        <span class="pill ${slot.available ? 'pill-active' : 'pill-busy'}">
                            ${slot.available ? 'Free' : 'Booked'}
                        </span>
                    </button>
                `).join('');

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
                        } catch (e) {
                            // 409 from the backend's overlap guard surfaces here.
                            const msg = e.status === 409
                                ? 'Slot was just taken. Please pick another.'
                                : (e.body?.message || 'Could not create booking');
                            UI.toast(msg, 'error');
                            // Refresh the picker so the user sees the new state.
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
        renderSidebar(stationsCache);

        stationsCache.forEach(s => {
            const marker = L.marker([s.latitude, s.longitude], {
                icon: buildMarkerIcon(s),
                opacity: s.active === false ? 0.55 : 1,
            }).addTo(map);
            marker.on('click', () => {
                focusStation(s.id);
                openStationDetail(s.id);
            });
            markersById.set(s.id, marker);
        });
    }

    window.MapView = { init, focusStation };
})();
