"use strict";

/* ──────────────────────────────────────────────────────────────────────────
 * EV Charging — client app (vanilla JS).
 * Role-aware: DRIVER books/manages own bookings; ADMIN manages stations,
 * connectors, station availability, and sees every booking.
 * Auth state (token/user/role) is set by login.html in localStorage.
 * ────────────────────────────────────────────────────────────────────────── */

const API = "";
const token = localStorage.getItem("ev_token");
const user = localStorage.getItem("ev_user");
const role = localStorage.getItem("ev_role");
const isAdmin = role === "ADMIN";

if (!token) window.location.href = "login.html";

// ── tiny helpers ─────────────────────────────────────────────────────────────
const $ = (sel, root = document) => root.querySelector(sel);
const today = () => new Date().toISOString().slice(0, 10);

function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k === "class") node.className = v;
        else if (k === "html") node.innerHTML = v;
        else if (k.startsWith("on") && typeof v === "function") node[k] = v;
        else if (v !== null && v !== undefined) node.setAttribute(k, v);
    }
    for (const c of children) {
        if (c == null) continue;
        node.append(c.nodeType ? c : document.createTextNode(c));
    }
    return node;
}

let toastTimer;
function toast(msg, kind = "ok") {
    const t = $("#toast");
    t.textContent = msg;
    t.className = "toast " + kind;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add("hidden"), 3200);
}

// ── API wrapper ──────────────────────────────────────────────────────────────
function authHeaders(extra = {}) {
    return Object.assign({ "Authorization": "Bearer " + token }, extra);
}

async function api(path, options = {}) {
    const res = await fetch(API + path, {
        ...options,
        headers: authHeaders(options.headers || {})
    });
    if (res.status === 401) {
        localStorage.clear();
        window.location.href = "login.html";
        return Promise.reject(new Error("unauthorized"));
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) throw new Error((data && data.message) || ("HTTP " + res.status));
    return data;
}

// ── modal ────────────────────────────────────────────────────────────────────
function openModal(title, bodyNode) {
    $("#modalTitle").textContent = title;
    const body = $("#modalBody");
    body.innerHTML = "";
    body.append(bodyNode);
    $("#modalBackdrop").classList.remove("hidden");
}
function closeModal() {
    $("#modalBackdrop").classList.add("hidden");
}
$("#modalClose").onclick = closeModal;
$("#modalBackdrop").onclick = (e) => { if (e.target.id === "modalBackdrop") closeModal(); };

// ── header / nav ─────────────────────────────────────────────────────────────
$("#who").textContent = `${user} · ${role}`;
$("#logoutBtn").onclick = () => { localStorage.clear(); window.location.href = "login.html"; };

function buildNav() {
    const nav = $("#nav");
    nav.innerHTML = "";
    const tabs = isAdmin
        ? [["map", "Map"], ["allBookings", "All bookings"], ["stations", "Manage stations"]]
        : [["map", "Map"], ["myBookings", "My bookings"]];
    for (const [key, label] of tabs) {
        nav.append(el("button", {
            class: "tab",
            "data-view": key,
            onclick: () => switchView(key)
        }, label));
    }
}

function switchView(view) {
    document.querySelectorAll(".tab").forEach(t =>
        t.classList.toggle("active", t.getAttribute("data-view") === view));
    const mapWrap = $("#mapWrap");
    mapWrap.style.display = (view === "map") ? "block" : "none";
    if (view === "map") { setTimeout(() => map.invalidateSize(), 0); resetPanel(); }
    else if (view === "myBookings") renderMyBookings();
    else if (view === "allBookings") renderAllBookings();
    else if (view === "stations") renderManageStations();
}

function resetPanel() {
    $("#panel").innerHTML = `<p class="muted">Select a charging station on the map to see connectors and availability.</p>`;
}

// ── map ──────────────────────────────────────────────────────────────────────
const map = L.map("map").setView([40.6264, 22.9484], 13);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19, attribution: "© OpenStreetMap contributors"
}).addTo(map);

let stationLayer = L.layerGroup().addTo(map);
let stationsCache = [];

const activeIcon = new L.Icon.Default();
const inactiveIcon = L.divIcon({
    className: "inactive-marker",
    html: '<div class="pin-off">⚡</div>',
    iconSize: [26, 26], iconAnchor: [13, 13]
});

async function loadStations() {
    stationsCache = await api("/api/stations");
    drawMarkers();
}

function drawMarkers() {
    stationLayer.clearLayers();
    // Drivers only see active stations on the map; admins see all (inactive greyed).
    const visible = stationsCache;   // everyone sees every station
    for (const s of visible) {
        const marker = L.marker([s.latitude, s.longitude], {
            icon: s.active ? activeIcon : inactiveIcon,
            opacity: s.active ? 1 : 0.6
        });
        marker.bindTooltip(s.name + (s.active ? "" : " (offline)"));
        marker.on("click", () => renderStation(s));
        stationLayer.addLayer(marker);
    }
}

// ── station detail panel ──────────────────────────────────────────────────────
function renderStation(station) {
    const panel = $("#panel");
    panel.innerHTML = "";

    const header = el("div", {},
        el("h2", {}, station.name),
        el("p", { class: "muted" }, station.address));

    if (!station.active) {
        header.append(el("p", { class: "badge-off" }, "This station is currently offline"));
    }
    panel.append(header);

    // Admin station controls
    if (isAdmin) {
        const controls = el("div", { class: "row wrap" },
            el("button", { class: "ghost-dark", onclick: () => toggleStation(station) },
                station.active ? "Take offline" : "Bring online"),
            el("button", { class: "ghost-dark", onclick: () => stationForm(station) }, "Edit"),
            el("button", { class: "ghost-dark", onclick: () => addConnectorForm(station) }, "Add connector"),
            el("button", { class: "danger", onclick: () => deleteStation(station) }, "Delete station"));
        panel.append(controls);
    }

    // Date picker (driver booking) / availability viewer
    const dateInput = el("input", { type: "date", id: "bookDate", value: today(), min: today() });
    panel.append(el("label", { class: "block" }, "Date", dateInput));
    panel.append(el("h3", {}, "Connectors"));
    const list = el("div", { id: "connectors" });
    panel.append(list);

    dateInput.onchange = () => drawConnectors(station);
    drawConnectors(station);
}

async function drawConnectors(station) {
    const wrap = $("#connectors");
    wrap.innerHTML = "";
    if (!station.connectors.length) {
        wrap.append(el("p", { class: "muted" }, "No connectors at this station."));
        return;
    }
    const date = $("#bookDate").value;
    for (const c of station.connectors) {
        let occupied = [];
        try { occupied = await api(`/api/connectors/${c.id}/availability?date=${date}`); }
        catch (e) { /* ignore per-connector failure */ }
        const taken = occupied.map(o => `${o.startTime}–${o.endTime}`).join(", ") || "none";

        const card = el("div", { class: "connector" },
            el("div", {}, el("strong", {}, c.type), ` · ${c.powerKw ?? "?"} kW`),
            el("div", { class: "muted small" }, "Booked: " + taken));

        // Drivers can book only when the station is active.
        if (!isAdmin && station.active) {
            const start = el("input", { type: "time", class: "start", value: "09:00" });
            const end = el("input", { type: "time", class: "end", value: "10:00" });
            const book = el("button", { class: "book" }, "Book");
            book.onclick = () => createBooking(c.id, date, start.value, end.value, station);
            card.append(el("div", { class: "row" }, start, end, book));
        }

        // Admins manage connectors.
        if (isAdmin) {
            card.append(el("div", { class: "row wrap" },
                el("button", { class: "ghost-dark", onclick: () => connectorForm(station, c) }, "Edit"),
                el("button", { class: "danger", onclick: () => deleteConnector(station, c) }, "Delete")));
        }
        wrap.append(card);
    }
}

async function createBooking(connectorId, date, startTime, endTime, station) {
    try {
        await api("/api/bookings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ connectorId, date, startTime, endTime })
        });
        toast("Booking confirmed");
        drawConnectors(station);
    } catch (e) { toast(e.message, "err"); }
}

// ── driver: my bookings ────────────────────────────────────────────────────────
async function renderMyBookings() {
    const panel = $("#panel");
    panel.innerHTML = "<h2>My bookings</h2>";
    let bookings;
    try { bookings = await api("/api/bookings/me"); }
    catch (e) { panel.append(el("p", { class: "error" }, e.message)); return; }
    if (!bookings.length) { panel.append(el("p", { class: "muted" }, "No bookings yet.")); return; }
    for (const b of bookings) panel.append(bookingCard(b, false));
}

// ── admin: all bookings ─────────────────────────────────────────────────────────
async function renderAllBookings() {
    const panel = $("#panel");
    panel.innerHTML = "<h2>All bookings</h2>";

    let bookings;
    try { bookings = await api("/api/bookings"); }
    catch (e) { panel.append(el("p", { class: "error" }, e.message)); return; }
    if (!bookings.length) { panel.append(el("p", { class: "muted" }, "No bookings in the system.")); return; }

    // Status filter
    const filter = el("select", { class: "select" },
        el("option", { value: "ALL" }, "All statuses"),
        el("option", { value: "CONFIRMED" }, "Confirmed"),
        el("option", { value: "CANCELLED" }, "Cancelled"),
        el("option", { value: "COMPLETED" }, "Completed"));
    panel.append(el("div", { class: "row" }, filter));

    const listWrap = el("div", {});
    panel.append(listWrap);

    const render = () => {
        const f = filter.value;
        // Sort by date then start time, newest first; group by date.
        const rows = bookings
            .filter(b => f === "ALL" || b.status === f)
            .sort((a, b) => (b.date + b.startTime).localeCompare(a.date + a.startTime));
        listWrap.innerHTML = "";
        if (!rows.length) { listWrap.append(el("p", { class: "muted" }, "Nothing matches.")); return; }
        let lastDate = null;
        for (const b of rows) {
            if (b.date !== lastDate) { listWrap.append(el("h4", { class: "date-head" }, b.date)); lastDate = b.date; }
            listWrap.append(bookingCard(b, true));
        }
    };
    filter.onchange = render;
    render();
}

function bookingCard(b, admin) {
    const card = el("div", { class: "connector" },
        el("div", {}, el("strong", {}, b.stationName), ` · ${b.connectorType}`),
        el("div", { class: "muted small" },
            `${b.date} ${b.startTime}–${b.endTime} · `,
            el("span", { class: "status status-" + b.status.toLowerCase() }, b.status)));

    if (admin) {
        card.append(el("div", { class: "muted small" }, "Driver: " + b.username));
    }

    const actions = el("div", { class: "row wrap" });
    if (b.status === "CONFIRMED") {
        actions.append(el("button", { class: "ghost-dark", onclick: () => editBookingForm(b, admin) }, "Modify"));
        actions.append(el("button", { class: "danger", onclick: () => cancelBooking(b, admin) }, "Cancel"));
    }
    if (admin) {
        actions.append(el("button", { class: "danger", onclick: () => purgeBooking(b) }, "Delete"));
    }
    if (actions.childNodes.length) card.append(actions);
    return card;
}

async function cancelBooking(b, admin) {
    try {
        await api(`/api/bookings/${b.id}`, { method: "DELETE" });
        toast("Booking cancelled");
        admin ? renderAllBookings() : renderMyBookings();
    } catch (e) { toast(e.message, "err"); }
}

async function purgeBooking(b) {
    if (!confirm("Permanently delete this booking?")) return;
    try {
        await api(`/api/bookings/${b.id}/purge`, { method: "DELETE" });
        toast("Booking deleted");
        renderAllBookings();
    } catch (e) { toast(e.message, "err"); }
}

function editBookingForm(b, admin) {
    const date = el("input", { type: "date", value: b.date, min: today() });
    const start = el("input", { type: "time", value: b.startTime });
    const end = el("input", { type: "time", value: b.endTime });
    const save = el("button", { class: "book" }, "Save changes");
    save.onclick = async () => {
        try {
            await api(`/api/bookings/${b.id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ date: date.value, startTime: start.value, endTime: end.value })
            });
            closeModal();
            toast("Booking updated");
            admin ? renderAllBookings() : renderMyBookings();
        } catch (e) { toast(e.message, "err"); }
    };
    openModal("Modify booking",
        el("div", { class: "form" },
            el("label", { class: "block" }, "Date", date),
            el("label", { class: "block" }, "Start", start),
            el("label", { class: "block" }, "End", end),
            save));
}

// ── admin: manage stations ────────────────────────────────────────────────────
async function renderManageStations() {
    const panel = $("#panel");
    panel.innerHTML = "<h2>Manage stations</h2>";
    panel.append(el("button", { class: "book", onclick: () => stationForm(null) }, "+ New station"));

    try { stationsCache = await api("/api/stations"); }
    catch (e) { panel.append(el("p", { class: "error" }, e.message)); return; }

    for (const s of stationsCache) {
        const card = el("div", { class: "connector" },
            el("div", {},
                el("strong", {}, s.name),
                s.active ? null : el("span", { class: "badge-off inline" }, "offline")),
            el("div", { class: "muted small" }, s.address),
            el("div", { class: "muted small" }, `${s.connectors.length} connector(s)`),
            el("div", { class: "row wrap" },
                el("button", { class: "ghost-dark", onclick: () => toggleStation(s) },
                    s.active ? "Take offline" : "Bring online"),
                el("button", { class: "ghost-dark", onclick: () => stationForm(s) }, "Edit"),
                el("button", { class: "ghost-dark", onclick: () => addConnectorForm(s) }, "Add connector"),
                el("button", { class: "danger", onclick: () => deleteStation(s) }, "Delete")));
        panel.append(card);
    }
}

async function toggleStation(s) {
    try {
        await api(`/api/stations/${s.id}/availability`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ active: !s.active })
        });
        toast(s.active ? "Station taken offline" : "Station brought online");
        await loadStations();
        // refresh whichever admin view is open
        const open = document.querySelector(".tab.active")?.getAttribute("data-view");
        if (open === "stations") renderManageStations();
        else resetPanel();
    } catch (e) { toast(e.message, "err"); }
}

function stationForm(station) {
    const editing = !!station;
    const name = el("input", { type: "text", value: editing ? station.name : "" });
    const address = el("input", { type: "text", value: editing ? station.address : "" });
    const lat = el("input", { type: "number", step: "any", value: editing ? station.latitude : "40.6264" });
    const lng = el("input", { type: "number", step: "any", value: editing ? station.longitude : "22.9484" });
    const save = el("button", { class: "book" }, editing ? "Save changes" : "Create station");
    save.onclick = async () => {
        const body = {
            name: name.value.trim(), address: address.value.trim(),
            latitude: parseFloat(lat.value), longitude: parseFloat(lng.value)
        };
        try {
            if (editing) await api(`/api/stations/${station.id}`, {
                method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
            });
            else await api("/api/stations", {
                method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
            });
            closeModal();
            toast(editing ? "Station updated" : "Station created");
            await loadStations();
            renderManageStations();
        } catch (e) { toast(e.message, "err"); }
    };
    openModal(editing ? "Edit station" : "New station",
        el("div", { class: "form" },
            el("label", { class: "block" }, "Name", name),
            el("label", { class: "block" }, "Address", address),
            el("label", { class: "block" }, "Latitude", lat),
            el("label", { class: "block" }, "Longitude", lng),
            save));
}

async function deleteStation(s) {
    if (!confirm(`Delete "${s.name}" and all its connectors/bookings?`)) return;
    try {
        await api(`/api/stations/${s.id}`, { method: "DELETE" });
        toast("Station deleted");
        await loadStations();
        renderManageStations();
    } catch (e) { toast(e.message, "err"); }
}

// ── admin: connectors ───────────────────────────────────────────────────────────
const CONNECTOR_TYPES = ["TYPE2", "CCS", "CHADEMO", "TESLA"];

function addConnectorForm(station) { connectorForm(station, null); }

function connectorForm(station, connector) {
    const editing = !!connector;
    const type = el("select", { class: "select" },
        ...CONNECTOR_TYPES.map(t => el("option", { value: t, ...(editing && connector.type === t ? { selected: "" } : {}) }, t)));
    const power = el("input", { type: "number", step: "any", value: editing ? (connector.powerKw ?? "") : "" });
    const save = el("button", { class: "book" }, editing ? "Save changes" : "Add connector");
    save.onclick = async () => {
        const body = {
            type: type.value,
            powerKw: power.value ? parseFloat(power.value) : null,
            stationId: station.id
        };
        try {
            if (editing) await api(`/api/connectors/${connector.id}`, {
                method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
            });
            else await api("/api/connectors", {
                method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
            });
            closeModal();
            toast(editing ? "Connector updated" : "Connector added");
            await loadStations();
            // refresh detail/list views
            const fresh = stationsCache.find(s => s.id === station.id);
            const open = document.querySelector(".tab.active")?.getAttribute("data-view");
            if (open === "stations") renderManageStations();
            else if (fresh) renderStation(fresh);
        } catch (e) { toast(e.message, "err"); }
    };
    openModal(editing ? "Edit connector" : "Add connector",
        el("div", { class: "form" },
            el("label", { class: "block" }, "Type", type),
            el("label", { class: "block" }, "Power (kW)", power),
            save));
}

async function deleteConnector(station, connector) {
    if (!confirm("Delete this connector and its bookings?")) return;
    try {
        await api(`/api/connectors/${connector.id}`, { method: "DELETE" });
        toast("Connector deleted");
        await loadStations();
        const fresh = stationsCache.find(s => s.id === station.id);
        const open = document.querySelector(".tab.active")?.getAttribute("data-view");
        if (open === "stations") renderManageStations();
        else if (fresh) renderStation(fresh);
    } catch (e) { toast(e.message, "err"); }
}

// ── boot ──────────────────────────────────────────────────────────────────────
buildNav();
switchView("map");
loadStations().catch(e => { $("#panel").innerHTML = `<p class="error">${e.message}</p>`; });