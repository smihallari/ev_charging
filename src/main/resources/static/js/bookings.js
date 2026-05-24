/* ============================================================================
   bookings.js — driver's "My Bookings" view

   Reads bookings from the API stub, renders them in the sidebar grouped
   by status (active first, then completed/cancelled), and lets the
   driver cancel an active booking from a confirmation modal.
   ============================================================================ */

(function () {
    'use strict';

    let bookingsCache = [];

    const STATUS_PILL_CLASS = {
        ACTIVE:    'pill-active',
        CANCELLED: 'pill-cancelled',
        COMPLETED: 'pill-completed',
    };

    /** Render the bookings list. Active first, then everything else. */
    function renderList(bookings) {
        const list = document.getElementById('bookings-list');
        if (!list) return;

        if (!bookings.length) {
            list.innerHTML = `
                <div class="px-6 py-12 text-center text-sm text-[color:var(--text-tertiary)]">
                    No bookings yet. Browse stations on the map and book a slot.
                </div>`;
            return;
        }

        const active   = bookings.filter(b => b.status === 'ACTIVE');
        const archived = bookings.filter(b => b.status !== 'ACTIVE');

        list.innerHTML = `
            ${active.length ? `
                <div class="px-6 pt-4 pb-2 text-[10px] uppercase tracking-wider
                            font-mono text-[color:var(--text-tertiary)]">
                    Upcoming · ${active.length}
                </div>
                ${active.map(renderRow).join('')}
            ` : ''}
            ${archived.length ? `
                <div class="px-6 pt-4 pb-2 text-[10px] uppercase tracking-wider
                            font-mono text-[color:var(--text-tertiary)]">
                    Archive · ${archived.length}
                </div>
                ${archived.map(renderRow).join('')}
            ` : ''}
        `;

        list.querySelectorAll('[data-booking-id]').forEach(row => {
            row.addEventListener('click', () => {
                const id = Number(row.dataset.bookingId);
                openBookingDetail(id);
            });
        });
    }

    function renderRow(b) {
        const pillClass = STATUS_PILL_CLASS[b.status] || 'pill-cancelled';
        return `
            <div class="station-row" data-booking-id="${b.id}">
                <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0 flex-1">
                        <div class="text-sm font-medium truncate">
                            ${UI.escapeHtml(b.station.name)}
                        </div>
                        <div class="text-xs text-[color:var(--text-tertiary)] mt-0.5 font-mono">
                            ${UI.formatDate(b.date)} · ${b.startTime} → ${b.endTime}
                        </div>
                    </div>
                    <span class="pill ${pillClass}">${b.status}</span>
                </div>
                <div class="mt-2 text-[10px] font-mono text-[color:var(--text-tertiary)]">
                    Connector #${b.connector.id} · ${b.connector.type}
                </div>
            </div>`;
    }

    /** Open the detail modal for a booking. */
    function openBookingDetail(id) {
        const booking = bookingsCache.find(b => b.id === id);
        if (!booking) return;
        const modal = document.getElementById('booking-modal');
        if (!modal) return;

        modal.querySelector('[data-field="id"]').textContent       = `#${booking.id}`;
        modal.querySelector('[data-field="station"]').textContent  = booking.station.name;
        modal.querySelector('[data-field="connector"]').textContent =
            `Connector #${booking.connector.id} · ${booking.connector.type}`;
        modal.querySelector('[data-field="date"]').textContent     = UI.formatDate(booking.date);
        modal.querySelector('[data-field="time"]').textContent     = `${booking.startTime} → ${booking.endTime}`;
        modal.querySelector('[data-field="status"]').textContent   = booking.status;
        modal.querySelector('[data-field="status"]').className     =
            `pill ${STATUS_PILL_CLASS[booking.status] || 'pill-cancelled'}`;

        const cancelBtn = modal.querySelector('[data-action="cancel"]');
        if (booking.status === 'ACTIVE') {
            cancelBtn.style.display = '';
            cancelBtn.onclick = async () => {
                try {
                    await API.cancelBooking(booking.id);
                    UI.toast('Booking cancelled');
                    UI.closeModal('booking-modal');
                    booking.status = 'CANCELLED';
                    renderList(bookingsCache);
                } catch {
                    UI.toast('Cancel failed', 'error');
                }
            };
        } else {
            cancelBtn.style.display = 'none';
        }

        UI.openModal('booking-modal');
    }

    async function init() {
        try {
            bookingsCache = await API.listMyBookings();
        } catch {
            UI.toast('Failed to load bookings', 'error');
            bookingsCache = [];
        }
        renderList(bookingsCache);
    }

    window.BookingsView = { init };
})();
