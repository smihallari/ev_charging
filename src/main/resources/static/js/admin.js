/* ============================================================================
   admin.js — admin dashboard

   Tabbed view over Bookings / Stations / Connectors / Slots. Tab state
   is purely in-page (no URL hash) for the assessment scope; production
   would route via history.pushState so refresh / sharing works.

   All actions hit the real backend through API.* helpers. Edit / delete
   buttons use the browser's confirm() for destructive operations —
   adequate for an admin console of this size.
   ============================================================================ */

(function () {
    'use strict';

    let bookingsCache = [];
    let stationsCache = [];

    // ----------------------------------------------------------------------
    // Tab switching
    // ----------------------------------------------------------------------

    function selectTab(name) {
        document.querySelectorAll('[data-tab]').forEach(t => {
            t.setAttribute('data-active', t.dataset.tab === name ? 'true' : 'false');
        });
        document.querySelectorAll('[data-panel]').forEach(p => {
            p.style.display = p.dataset.panel === name ? '' : 'none';
        });
    }

    // ----------------------------------------------------------------------
    // Bookings tab
    // ----------------------------------------------------------------------

    /**
     * Map a normalised booking status to the right pill class. The API
     * adapter turned CONFIRMED into ACTIVE on the way in, so 'ACTIVE'
     * is what we see for in-progress reservations.
     */
    const STATUS_PILL = {
        ACTIVE: 'pill-active',
        CANCELLED: 'pill-cancelled',
        COMPLETED: 'pill-completed',
    };

    async function loadBookings() {
        const list = document.getElementById('admin-bookings-list');
        if (!list) return;
        try {
            // Admin endpoint — every booking in the system.
            bookingsCache = await API.listAllBookings();
            renderBookings();
        } catch (e) {
            list.innerHTML = `<tr><td colspan="7"
                class="px-4 py-8 text-center text-sm text-[color:var(--danger)]">
                Failed to load bookings.</td></tr>`;
            UI.toast('Failed to load bookings', 'error');
        }
    }

    function renderBookings() {
        const list = document.getElementById('admin-bookings-list');
        if (!list) return;
        if (!bookingsCache.length) {
            list.innerHTML = `<tr><td colspan="7"
                class="px-4 py-8 text-center text-sm text-[color:var(--text-tertiary)]">
                No bookings in the system.</td></tr>`;
            return;
        }
        list.innerHTML = bookingsCache.map(b => `
            <tr class="border-b border-[color:var(--border-subtle)]
                       hover:bg-[color:var(--bg-surface-2)]
                       transition-colors">
                <td class="px-4 py-3 font-mono text-xs">#${b.id}</td>
                <td class="px-4 py-3 text-sm">${UI.escapeHtml(b.station.name)}</td>
                <td class="px-4 py-3 font-mono text-xs">#${b.connector.id} ${b.connector.type}</td>
                <td class="px-4 py-3 font-mono text-xs">${b.date}</td>
                <td class="px-4 py-3 font-mono text-xs">${b.startTime}–${b.endTime}</td>
                <td class="px-4 py-3">
                    <span class="pill ${STATUS_PILL[b.status] || 'pill-cancelled'}">${b.status}</span>
                </td>
                <td class="px-4 py-3 text-right whitespace-nowrap">
                    ${b.status === 'ACTIVE'
                ? `<button class="btn-secondary text-xs mr-2" data-action="modify" data-id="${b.id}">Modify</button>
                        <button class="btn-secondary text-xs mr-2" data-action="cancel" data-id="${b.id}">Cancel</button>`
                : ''}
                    <button class="btn-danger text-xs" data-action="purge" data-id="${b.id}">Delete</button>
                </td>
            </tr>
        `).join('');

        // Wire row actions
        list.querySelectorAll('[data-action="cancel"]').forEach(btn => {
            btn.addEventListener('click', () => cancelBooking(Number(btn.dataset.id)));
        });
        list.querySelectorAll('[data-action="purge"]').forEach(btn => {
            btn.addEventListener('click', () => purgeBooking(Number(btn.dataset.id)));
        });
        list.querySelectorAll('[data-action="modify"]').forEach(btn => {
            btn.addEventListener('click', () => openBookingForm(Number(btn.dataset.id)));
        });
    }

    async function cancelBooking(id) {
        if (!confirm('Cancel this booking? The slot will be freed.')) return;
        try {
            await API.cancelBooking(id);
            UI.toast('Booking cancelled');
            await loadBookings();
        } catch (e) {
            UI.toast(e.body?.message || 'Cancel failed', 'error');
        }
    }

    async function purgeBooking(id) {
        if (!confirm('Permanently delete this booking row? This cannot be undone.')) return;
        try {
            await API.purgeBooking(id);
            UI.toast('Booking deleted');
            await loadBookings();
        } catch (e) {
            UI.toast(e.body?.message || 'Delete failed', 'error');
        }
    }
    function openBookingForm(id) {
        const b = bookingsCache.find(x => x.id === id);
        if (!b) return;
        ensureBookingModal();
        const modal = document.getElementById('booking-form-modal');

        modal.querySelector('[data-field="title"]').textContent =
            `Modify booking #${b.id} · ${b.station.name}`;
        modal.querySelector('[name="date"]').value = b.date;
        modal.querySelector('[name="startTime"]').value = b.startTime;
        modal.querySelector('[name="endTime"]').value = b.endTime;
        modal.querySelector('[data-action="save"]').onclick = () => saveBooking(id);

        UI.openModal('booking-form-modal');
    }

    async function saveBooking(id) {
        const modal = document.getElementById('booking-form-modal');
        const body = {
            date: modal.querySelector('[name="date"]').value,
            startTime: modal.querySelector('[name="startTime"]').value,
            endTime: modal.querySelector('[name="endTime"]').value,
        };
        if (!body.date || !body.startTime || !body.endTime) {
            UI.toast('All fields are required', 'error');
            return;
        }
        try {
            await API.updateBooking(id, body);
            UI.closeModal('booking-form-modal');
            UI.toast('Booking updated');
            await loadBookings();
        } catch (e) {
            UI.toast(e.body?.message || 'Update failed', 'error');
        }
    }

    function ensureBookingModal() {
        if (document.getElementById('booking-form-modal')) return;
        const wrap = document.createElement('div');
        wrap.id = 'booking-form-modal';
        wrap.className = 'modal-backdrop';
        wrap.setAttribute('data-open', 'false');
        wrap.innerHTML = `
            <div class="modal-card p-6">
                <div class="flex items-start justify-between gap-4 mb-6">
                    <h2 data-field="title" class="text-xl font-medium tracking-tight">Modify booking</h2>
                    <button data-modal-close
                            class="w-8 h-8 rounded-md hover:bg-[color:var(--bg-surface-2)]
                                   flex items-center justify-center
                                   text-[color:var(--text-secondary)] transition-colors shrink-0">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                             stroke="currentColor" stroke-width="2"
                             stroke-linecap="round" stroke-linejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18"/>
                            <line x1="6" y1="6" x2="18" y2="18"/>
                        </svg>
                    </button>
                </div>
                <div class="space-y-3">
                    <div>
                        <label class="block mb-2 text-xs uppercase tracking-wider font-mono
                                      text-[color:var(--text-tertiary)]">Date</label>
                        <input name="date" type="date" class="field">
                    </div>
                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <label class="block mb-2 text-xs uppercase tracking-wider font-mono
                                          text-[color:var(--text-tertiary)]">Start</label>
                            <input name="startTime" type="time" class="field">
                        </div>
                        <div>
                            <label class="block mb-2 text-xs uppercase tracking-wider font-mono
                                          text-[color:var(--text-tertiary)]">End</label>
                            <input name="endTime" type="time" class="field">
                        </div>
                    </div>
                </div>
                <div class="flex items-center gap-2 mt-6 pt-4 border-t border-[color:var(--border-subtle)]">
                    <button data-modal-close class="btn-secondary flex-1">Cancel</button>
                    <button data-action="save" class="btn-primary flex-1">Save</button>
                </div>
            </div>`;
        document.body.appendChild(wrap);
        wrap.addEventListener('click', (e) => {
            if (e.target === wrap) UI.closeModal('booking-form-modal');
        });
        wrap.querySelectorAll('[data-modal-close]').forEach(el => {
            el.addEventListener('click', () => UI.closeModal('booking-form-modal'));
        });
    }

    // ----------------------------------------------------------------------
    // Stations tab
    // ----------------------------------------------------------------------

    async function loadStations() {
        const list = document.getElementById('admin-stations-list');
        if (!list) return;
        try {
            stationsCache = await API.listStations();
            renderStations();
        } catch (e) {
            list.innerHTML = `<tr><td colspan="6"
                class="px-4 py-8 text-center text-sm text-[color:var(--danger)]">
                Failed to load stations.</td></tr>`;
            UI.toast('Failed to load stations', 'error');
        }
    }

    function renderStations() {
        const list = document.getElementById('admin-stations-list');
        if (!list) return;
        list.innerHTML = stationsCache.map(s => `
            <tr class="border-b border-[color:var(--border-subtle)]
                       hover:bg-[color:var(--bg-surface-2)]
                       transition-colors">
                <td class="px-4 py-3 font-mono text-xs">#${s.id}</td>
                <td class="px-4 py-3 text-sm">
                    ${UI.escapeHtml(s.name)}
                    ${s.active ? '' : '<span class="pill pill-cancelled ml-2" style="text-transform:none;font-size:9px">Offline</span>'}
                </td>
                <td class="px-4 py-3 text-sm text-[color:var(--text-secondary)]">
                    ${UI.escapeHtml(s.address)}
                </td>
                <td class="px-4 py-3 font-mono text-xs">
                    ${s.latitude.toFixed(4)}, ${s.longitude.toFixed(4)}
                </td>
                <td class="px-4 py-3 font-mono text-xs">${s.connectorCount}</td>
                <td class="px-4 py-3 text-right whitespace-nowrap">
                    <button class="btn-secondary text-xs mr-2"
                            data-action="toggle" data-id="${s.id}">
                        ${s.active ? 'Take offline' : 'Bring online'}
                    </button>
                    <button class="btn-secondary text-xs mr-2"
                            data-action="edit" data-id="${s.id}">Edit</button>
                    <button class="btn-danger text-xs"
                            data-action="delete" data-id="${s.id}">Delete</button>
                </td>
            </tr>
        `).join('');

        list.querySelectorAll('[data-action="toggle"]').forEach(btn =>
            btn.addEventListener('click', () => toggleStation(Number(btn.dataset.id))));
        list.querySelectorAll('[data-action="edit"]').forEach(btn =>
            btn.addEventListener('click', () => openStationForm(Number(btn.dataset.id))));
        list.querySelectorAll('[data-action="delete"]').forEach(btn =>
            btn.addEventListener('click', () => deleteStation(Number(btn.dataset.id))));
    }

    async function toggleStation(id) {
        const s = stationsCache.find(x => x.id === id);
        if (!s) return;
        try {
            await API.setStationAvailability(id, !s.active);
            UI.toast(s.active ? 'Station taken offline' : 'Station brought online');
            await loadStations();
        } catch (e) {
            UI.toast(e.body?.message || 'Failed to update station', 'error');
        }
    }

    async function deleteStation(id) {
        const s = stationsCache.find(x => x.id === id);
        if (!s) return;
        if (!confirm(`Delete "${s.name}" and all its connectors / bookings? This cannot be undone.`)) return;
        try {
            await API.deleteStation(id);
            UI.toast('Station deleted');
            await loadStations();
        } catch (e) {
            UI.toast(e.body?.message || 'Delete failed', 'error');
        }
    }

    /**
     * Open the station form modal. Pass null to create a new station,
     * or a station id to edit. The modal markup is injected once on
     * demand to keep admin.html cleaner.
     */
    function openStationForm(id) {
        const editing = id != null;
        const s = editing ? stationsCache.find(x => x.id === id) : null;
        ensureStationModal();
        const modal = document.getElementById('station-form-modal');

        modal.querySelector('[data-field="title"]').textContent =
            editing ? 'Edit station' : 'New station';
        modal.querySelector('[name="name"]').value = s ? s.name : '';
        modal.querySelector('[name="address"]').value = s ? s.address : '';
        modal.querySelector('[name="latitude"]').value = s ? s.latitude : 40.6401;
        modal.querySelector('[name="longitude"]').value = s ? s.longitude : 22.9444;
        modal.querySelector('[data-action="save"]').onclick = () => saveStation(editing ? id : null);

        UI.openModal('station-form-modal');
    }

    async function saveStation(id) {
        const modal = document.getElementById('station-form-modal');
        const body = {
            name: modal.querySelector('[name="name"]').value.trim(),
            address: modal.querySelector('[name="address"]').value.trim(),
            latitude: parseFloat(modal.querySelector('[name="latitude"]').value),
            longitude: parseFloat(modal.querySelector('[name="longitude"]').value),
        };
        if (!body.name || !body.address || isNaN(body.latitude) || isNaN(body.longitude)) {
            UI.toast('All fields are required', 'error');
            return;
        }
        try {
            if (id) await API.updateStation(id, body);
            else await API.createStation(body);
            UI.closeModal('station-form-modal');
            UI.toast(id ? 'Station updated' : 'Station created');
            await loadStations();
        } catch (e) {
            UI.toast(e.body?.message || 'Save failed', 'error');
        }
    }

    /**
     * Inject the station form modal into the DOM the first time it's
     * needed. Cheaper than putting it permanently in every admin page.
     */
    function ensureStationModal() {
        if (document.getElementById('station-form-modal')) return;
        const wrap = document.createElement('div');
        wrap.id = 'station-form-modal';
        wrap.className = 'modal-backdrop';
        wrap.setAttribute('data-open', 'false');
        wrap.innerHTML = `
            <div class="modal-card p-6">
                <div class="flex items-start justify-between gap-4 mb-6">
                    <h2 data-field="title" class="text-xl font-medium tracking-tight">Station</h2>
                    <button data-modal-close
                            class="w-8 h-8 rounded-md hover:bg-[color:var(--bg-surface-2)]
                                   flex items-center justify-center
                                   text-[color:var(--text-secondary)] transition-colors shrink-0">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                             stroke="currentColor" stroke-width="2"
                             stroke-linecap="round" stroke-linejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18"/>
                            <line x1="6" y1="6" x2="18" y2="18"/>
                        </svg>
                    </button>
                </div>
                <div class="space-y-3">
                    <div>
                        <label class="block mb-2 text-xs uppercase tracking-wider font-mono
                                      text-[color:var(--text-tertiary)]">Name</label>
                        <input name="name" type="text" class="field">
                    </div>
                    <div>
                        <label class="block mb-2 text-xs uppercase tracking-wider font-mono
                                      text-[color:var(--text-tertiary)]">Address</label>
                        <input name="address" type="text" class="field">
                    </div>
                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <label class="block mb-2 text-xs uppercase tracking-wider font-mono
                                          text-[color:var(--text-tertiary)]">Latitude</label>
                            <input name="latitude" type="number" step="any" class="field">
                        </div>
                        <div>
                            <label class="block mb-2 text-xs uppercase tracking-wider font-mono
                                          text-[color:var(--text-tertiary)]">Longitude</label>
                            <input name="longitude" type="number" step="any" class="field">
                        </div>
                    </div>
                </div>
                <div class="flex items-center gap-2 mt-6 pt-4 border-t border-[color:var(--border-subtle)]">
                    <button data-modal-close class="btn-secondary flex-1">Cancel</button>
                    <button data-action="save" class="btn-primary flex-1">Save</button>
                </div>
            </div>`;
        document.body.appendChild(wrap);

        // Wire close handlers for the just-injected modal.
        wrap.addEventListener('click', (e) => {
            if (e.target === wrap) UI.closeModal('station-form-modal');
        });
        wrap.querySelectorAll('[data-modal-close]').forEach(el => {
            el.addEventListener('click', () => UI.closeModal('station-form-modal'));
        });
    }

    // ----------------------------------------------------------------------
    // Connectors tab — picks a station, then lists its connectors
    // ----------------------------------------------------------------------

    const CONNECTOR_TYPES = ['TYPE2', 'CCS', 'CHADEMO', 'TESLA'];

    function renderConnectorsPanel() {
        const panel = document.querySelector('[data-panel="connectors"]');
        if (!panel) return;
        if (!stationsCache.length) {
            panel.innerHTML = `<div class="card text-center py-16 text-[color:var(--text-tertiary)]">
                <div class="text-sm">No stations yet — create one in the Stations tab.</div></div>`;
            return;
        }
        panel.innerHTML = `
            <div class="flex items-center justify-between mb-4">
                <div class="text-[10px] uppercase tracking-wider font-mono
                            text-[color:var(--text-tertiary)]">Connectors</div>
                <div class="flex items-center gap-2">
                    <label class="text-[10px] uppercase tracking-wider font-mono
                                  text-[color:var(--text-tertiary)]">Station</label>
                    <select id="connector-station-picker" class="field" style="width:auto;min-width:200px;padding:8px 12px">
                        ${stationsCache.map(s =>
            `<option value="${s.id}">${UI.escapeHtml(s.name)}</option>`).join('')}
                    </select>
                    <button id="add-connector-btn" class="btn-primary text-sm">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                             stroke="currentColor" stroke-width="2.5"
                             stroke-linecap="round" stroke-linejoin="round">
                            <line x1="12" y1="5" x2="12" y2="19"/>
                            <line x1="5" y1="12" x2="19" y2="12"/>
                        </svg>
                        New connector
                    </button>
                </div>
            </div>
            <div class="card !p-0 overflow-hidden">
                <table class="w-full">
                    <thead class="bg-[color:var(--bg-surface-3)]
                                   border-b border-[color:var(--border-subtle)]">
                        <tr class="text-left text-[10px] uppercase tracking-wider
                                   font-mono text-[color:var(--text-tertiary)]">
                            <th class="px-4 py-2.5">ID</th>
                            <th class="px-4 py-2.5">Type</th>
                            <th class="px-4 py-2.5">Power (kW)</th>
                            <th class="px-4 py-2.5 text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody id="admin-connectors-list"></tbody>
                </table>
            </div>`;

        const picker = document.getElementById('connector-station-picker');
        picker.addEventListener('change', () => renderConnectorRows(Number(picker.value)));
        document.getElementById('add-connector-btn').addEventListener('click',
            () => openConnectorForm(Number(picker.value), null));
        renderConnectorRows(Number(picker.value));
    }

    function renderConnectorRows(stationId) {
        const list = document.getElementById('admin-connectors-list');
        const s = stationsCache.find(x => x.id === stationId);
        if (!list || !s) return;
        if (!s.connectors.length) {
            list.innerHTML = `<tr><td colspan="4"
                class="px-4 py-8 text-center text-sm text-[color:var(--text-tertiary)]">
                No connectors at this station yet.</td></tr>`;
            return;
        }
        list.innerHTML = s.connectors.map(c => `
            <tr class="border-b border-[color:var(--border-subtle)]
                       hover:bg-[color:var(--bg-surface-2)] transition-colors">
                <td class="px-4 py-3 font-mono text-xs">#${c.id}</td>
                <td class="px-4 py-3 text-sm">${c.type}</td>
                <td class="px-4 py-3 font-mono text-xs">${c.powerKw ?? '—'}</td>
                <td class="px-4 py-3 text-right whitespace-nowrap">
                    <button class="btn-secondary text-xs mr-2"
                            data-conn-edit="${c.id}">Edit</button>
                    <button class="btn-danger text-xs"
                            data-conn-delete="${c.id}">Delete</button>
                </td>
            </tr>`).join('');

        list.querySelectorAll('[data-conn-edit]').forEach(btn =>
            btn.addEventListener('click', () =>
                openConnectorForm(stationId, Number(btn.dataset.connEdit))));
        list.querySelectorAll('[data-conn-delete]').forEach(btn =>
            btn.addEventListener('click', () =>
                deleteConnector(Number(btn.dataset.connDelete))));
    }

    function openConnectorForm(stationId, connectorId) {
        ensureConnectorModal();
        const modal = document.getElementById('connector-form-modal');
        const s = stationsCache.find(x => x.id === stationId);
        const c = connectorId ? s?.connectors.find(x => x.id === connectorId) : null;

        modal.querySelector('[data-field="title"]').textContent =
            c ? 'Edit connector' : 'New connector';
        modal.querySelector('[name="type"]').value = c ? c.type : 'TYPE2';
        modal.querySelector('[name="powerKw"]').value = c ? (c.powerKw ?? '') : '';
        modal.querySelector('[data-action="save"]').onclick =
            () => saveConnector(stationId, connectorId);

        UI.openModal('connector-form-modal');
    }

    async function saveConnector(stationId, connectorId) {
        const modal = document.getElementById('connector-form-modal');
        const powerStr = modal.querySelector('[name="powerKw"]').value;
        const body = {
            type: modal.querySelector('[name="type"]').value,
            powerKw: powerStr ? parseFloat(powerStr) : null,
            stationId,
        };
        try {
            if (connectorId) await API.updateConnector(connectorId, body);
            else await API.createConnector(body);
            UI.closeModal('connector-form-modal');
            UI.toast(connectorId ? 'Connector updated' : 'Connector created');
            await loadStations();           // refresh the cache
            renderConnectorRows(stationId); // and the table
        } catch (e) {
            UI.toast(e.body?.message || 'Save failed', 'error');
        }
    }

    async function deleteConnector(id) {
        if (!confirm('Delete this connector and its bookings?')) return;
        try {
            await API.deleteConnector(id);
            UI.toast('Connector deleted');
            await loadStations();
            // Re-render whichever station is currently shown
            const picker = document.getElementById('connector-station-picker');
            if (picker) renderConnectorRows(Number(picker.value));
        } catch (e) {
            UI.toast(e.body?.message || 'Delete failed', 'error');
        }
    }

    function ensureConnectorModal() {
        if (document.getElementById('connector-form-modal')) return;
        const wrap = document.createElement('div');
        wrap.id = 'connector-form-modal';
        wrap.className = 'modal-backdrop';
        wrap.setAttribute('data-open', 'false');
        wrap.innerHTML = `
            <div class="modal-card p-6">
                <div class="flex items-start justify-between gap-4 mb-6">
                    <h2 data-field="title" class="text-xl font-medium tracking-tight">Connector</h2>
                    <button data-modal-close
                            class="w-8 h-8 rounded-md hover:bg-[color:var(--bg-surface-2)]
                                   flex items-center justify-center
                                   text-[color:var(--text-secondary)] transition-colors shrink-0">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                             stroke="currentColor" stroke-width="2"
                             stroke-linecap="round" stroke-linejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18"/>
                            <line x1="6" y1="6" x2="18" y2="18"/>
                        </svg>
                    </button>
                </div>
                <div class="space-y-3">
                    <div>
                        <label class="block mb-2 text-xs uppercase tracking-wider font-mono
                                      text-[color:var(--text-tertiary)]">Type</label>
                        <select name="type" class="field">
                            ${CONNECTOR_TYPES.map(t => `<option value="${t}">${t}</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        <label class="block mb-2 text-xs uppercase tracking-wider font-mono
                                      text-[color:var(--text-tertiary)]">Power (kW)</label>
                        <input name="powerKw" type="number" step="any" class="field" placeholder="22.0">
                    </div>
                </div>
                <div class="flex items-center gap-2 mt-6 pt-4 border-t border-[color:var(--border-subtle)]">
                    <button data-modal-close class="btn-secondary flex-1">Cancel</button>
                    <button data-action="save" class="btn-primary flex-1">Save</button>
                </div>
            </div>`;
        document.body.appendChild(wrap);
        wrap.addEventListener('click', (e) => {
            if (e.target === wrap) UI.closeModal('connector-form-modal');
        });
        wrap.querySelectorAll('[data-modal-close]').forEach(el => {
            el.addEventListener('click', () => UI.closeModal('connector-form-modal'));
        });
    }

    // ----------------------------------------------------------------------
    // "New station" button in the header
    // ----------------------------------------------------------------------

    function wireNewStationButton() {
        const btn = document.querySelector('[data-panel="stations"] .btn-primary');
        if (btn) btn.addEventListener('click', () => openStationForm(null));
    }

    // ----------------------------------------------------------------------
    // Init
    // ----------------------------------------------------------------------

    async function init() {
        document.querySelectorAll('[data-tab]').forEach(tab => {
            tab.addEventListener('click', () => {
                selectTab(tab.dataset.tab);
                // Lazy-render the connectors panel when its tab opens —
                // depends on stationsCache being populated.
                if (tab.dataset.tab === 'connectors') renderConnectorsPanel();
            });
        });
        selectTab('bookings');
        wireNewStationButton();
        await Promise.all([loadBookings(), loadStations()]);
    }

    window.AdminView = { init };
})();
