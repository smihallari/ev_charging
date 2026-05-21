"use strict";

const API = "";
const token = localStorage.getItem("ev_token");
const role = localStorage.getItem("ev_role");
if (!token) window.location.href = "login.html";

const panel = document.getElementById("panel");
document.getElementById("who").textContent =
    localStorage.getItem("ev_user") + " (" + role + ")";

document.getElementById("logoutBtn").onclick = () => {
    localStorage.clear();
    window.location.href = "login.html";
};
document.getElementById("myBookingsBtn").onclick = renderMyBookings;

function authHeaders(extra = {}) {
    return Object.assign({"Authorization": "Bearer " + token}, extra);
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

// ── Map ──────────────────────────────────────────────────────────────────────
const map = L.map("map").setView([40.6264, 22.9484], 13);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "© OpenStreetMap contributors"
}).addTo(map);

async function loadStations() {
    const stations = await api("/api/stations");
    stations.forEach(s => {
        L.marker([s.latitude, s.longitude])
            .addTo(map)
            .bindTooltip(s.name)
            .on("click", () => renderStation(s));
    });
}

// ── Station detail + booking ──────────────────────────────────────────────────
function renderStation(station) {
    const today = new Date().toISOString().slice(0, 10);
    panel.innerHTML = `
        <h2>${station.name}</h2>
        <p class="muted">${station.address}</p>
        <label class="block">Date
            <input type="date" id="bookDate" value="${today}" min="${today}"/>
        </label>
        <h3>Connectors</h3>
        <div id="connectors"></div>`;
    document.getElementById("bookDate").onchange = () => drawConnectors(station);
    drawConnectors(station);
}

async function drawConnectors(station) {
    const date = document.getElementById("bookDate").value;
    const wrap = document.getElementById("connectors");
    wrap.innerHTML = "";
    for (const c of station.connectors) {
        const occupied = await api(`/api/connectors/${c.id}/availability?date=${date}`);
        const taken = occupied.map(o => `${o.startTime}–${o.endTime}`).join(", ") || "none";
        const div = document.createElement("div");
        div.className = "connector";
        div.innerHTML = `
            <strong>${c.type}</strong> · ${c.powerKw ?? "?"} kW
            <div class="muted small">Booked: ${taken}</div>
            <div class="row">
                <input type="time" class="start" value="09:00"/>
                <input type="time" class="end" value="10:00"/>
                <button class="book">Book</button>
            </div>`;
        div.querySelector(".book").onclick = () =>
            createBooking(c.id, date,
                div.querySelector(".start").value,
                div.querySelector(".end").value, station);
        wrap.appendChild(div);
    }
}

async function createBooking(connectorId, date, startTime, endTime, station) {
    try {
        await api("/api/bookings", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({connectorId, date, startTime, endTime})
        });
        alert("Booking confirmed!");
        drawConnectors(station);
    } catch (e) {
        alert(e.message);
    }
}

// ── My bookings ────────────────────────────────────────────────────────────────
async function renderMyBookings() {
    const bookings = await api("/api/bookings/me");
    panel.innerHTML = "<h2>My bookings</h2>";
    if (!bookings.length) {
        panel.innerHTML += "<p class='muted'>No bookings yet.</p>";
        return;
    }
    bookings.forEach(b => {
        const div = document.createElement("div");
        div.className = "connector";
        div.innerHTML = `
            <strong>${b.stationName}</strong> · ${b.connectorType}
            <div class="muted small">${b.date} ${b.startTime}–${b.endTime} · ${b.status}</div>`;
        if (b.status === "CONFIRMED") {
            const btn = document.createElement("button");
            btn.className = "danger";
            btn.textContent = "Cancel";
            btn.onclick = async () => {
                try {
                    await api(`/api/bookings/${b.id}`, {method: "DELETE"});
                    renderMyBookings();
                } catch (e) {
                    alert(e.message);
                }
            };
            div.appendChild(btn);
        }
        panel.appendChild(div);
    });
}

loadStations().catch(e => {
    panel.innerHTML = `<p class="error">${e.message}</p>`;
});
