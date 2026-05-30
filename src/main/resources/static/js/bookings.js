/* 
    driver's "My Bookings" view 
*/

(function () {
    'use strict';

    let bookingsCache = [];

    const STATUS_PILL_CLASS = {
        ACTIVE:    'pill-active',
        CANCELLED: 'pill-cancelled',
        COMPLETED: 'pill-completed',
    };
 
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

    // Open the detail modal for a booking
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
        const modifyBtn = modal.querySelector('[data-action="modify"]');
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
            modifyBtn.style.display = '';
            modifyBtn.onclick = () => {
                UI.closeModal('booking-modal');
                openEditModal(booking);
            };
        } else {
            cancelBtn.style.display = 'none';
            modifyBtn.style.display = 'none';
        }

        UI.openModal('booking-modal');
    }

    // Build the list of valid start-hour HH:00 strings for a date.
    // On today's date, hours that have already begun are dropped.
    // Returns an array of strings like ["08:00", "09:00", ...] 

    function validStartHoursFor(dateISO) {
        const cfg = window.APP_CONFIG;
        const isToday = dateISO === UI.localTodayISO();
        const now = new Date();
        // Round up to the next whole hour so iff now is 16:30 the earliest bookable start is 17:00.  
        const earliestHourToday = isToday
            ? now.getHours() + (now.getMinutes() > 0 || now.getSeconds() > 0 ? 1 : 0)
            : 0;
        const hours = [];
        for (let h = cfg.SLOT_DAY_START_HOUR;
             h + cfg.SLOT_LENGTH_HOURS <= cfg.SLOT_DAY_END_HOUR;
             h += cfg.SLOT_LENGTH_HOURS) {
            if (h < earliestHourToday) continue;
            hours.push(String(h).padStart(2, '0') + ':00');
        }
        return hours;
    }
 
    function plusOneHour(hhmm) {
        const h = parseInt(hhmm.slice(0, 2), 10);
        return String(h + 1).padStart(2, '0') + ':00';
    }
 
    //    Hides hours already taken by another booking so the user can only pick what's bookable

    async function bookableStartHoursFor(dateISO, connectorId, ownBooking) {
        const grid = validStartHoursFor(dateISO);
        if (!grid.length) return [];
        try {
            const slots = await API.listSlots(connectorId, dateISO); 
            const byStart = new Map(slots.map(s => [s.startTime, s]));
            return grid.filter(hour => {
                const s = byStart.get(hour);
                if (!s) return true;                   
                if (s.available) return true;        
                if (s.reason === 'taken'
                    && ownBooking
                    && ownBooking.date === dateISO
                    && ownBooking.startTime === hour) {
                    return true;
                }
                return false;
            });
        } catch (e) {
            // If availability lookup fails, fall back to the unfilteredgrid 
            return grid;
        }
    }
 
    // Open the modify-booking modal pre-filled with the booking's current
    // date and time. The Start input is a dropdown of hours that are
    // actually free for this connector on the selected date and he End display is derived as
    // Start + 1 hour to match the system's hourly slot grid. Save calls PUT /api/bookings/{id} via API.updateBooking.  
    function openEditModal(booking) {
        const modal = document.getElementById('booking-edit-modal');
        if (!modal) return;

        modal.querySelector('[data-field="id"]').textContent       = `#${booking.id}`;
        modal.querySelector('[data-field="station"]').textContent  = booking.station.name;
        modal.querySelector('[data-field="connector"]').textContent =
            `Connector #${booking.connector.id} · ${booking.connector.type}`;

        const dateInput  = modal.querySelector('[data-field="date"]');
        const startInput = modal.querySelector('[data-field="start"]');    
        const endDisplay = modal.querySelector('[data-field="end"]');  
 
        dateInput.min   = UI.localTodayISO();
        dateInput.value = booking.date < UI.localTodayISO()
            ? UI.localTodayISO()    
            : booking.date;
 
        let rebuildToken = 0;
        async function rebuildStartOptions() {
            const myToken = ++rebuildToken;
            startInput.disabled = true;
            startInput.innerHTML = '<option value="">Loading…</option>';
            endDisplay.textContent = '—';

            const hours = await bookableStartHoursFor(
                dateInput.value, booking.connector.id, booking);
            if (myToken !== rebuildToken) return;     // user changed date again

            if (!hours.length) {
                startInput.innerHTML =
                    '<option value="">No free hours on this date</option>';
                startInput.disabled = true;
                endDisplay.textContent = '—';
                return;
            }
            startInput.disabled = false;
            startInput.innerHTML = hours
                .map(h => `<option value="${h}">${h}</option>`).join('');
 
            const preferred = booking.startTime;
            startInput.value = hours.includes(preferred) ? preferred : hours[0];
            endDisplay.textContent = plusOneHour(startInput.value);
        }

        rebuildStartOptions();
        dateInput.onchange  = rebuildStartOptions;
        startInput.onchange = () => {
            endDisplay.textContent = plusOneHour(startInput.value) || '—';
        };

        const saveBtn = modal.querySelector('[data-action="save"]');
        saveBtn.onclick = async () => {
            const date      = dateInput.value;
            const startTime = startInput.value;
            if (!date || !startTime) {
                UI.toast('Pick a date and an available hour', 'error');
                return;
            }
            const endTime = plusOneHour(startTime);
            try {
                await API.updateBooking(booking.id, { date, startTime, endTime });
                UI.toast('Booking updated');
                UI.closeModal('booking-edit-modal'); 
                await init();
            } catch (e) {
                const msg = e.status === 409
                    ? 'That slot is already taken. Please pick another time.'
                    : (e.body?.message || 'Could not update booking');
                UI.toast(msg, 'error');
            }
        };

        UI.openModal('booking-edit-modal');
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
