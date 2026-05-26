/* ============================================================================
   ui.js — UI primitives shared across pages

   This file owns the small interaction patterns used everywhere:
     - sidebar collapse / expand (driven by a data-attribute on the shell)
     - modal open / close (driven by a data-attribute on the backdrop)
     - toast notifications (programmatic, with auto-dismiss)
     - tiny helpers (formatting dates, escaping HTML)

   No frameworks, no build step. Plain ES2020 in the browser.
   ============================================================================ */

(function () {
    'use strict';

    // ----------------------------------------------------------------------
    // Sidebar
    // ----------------------------------------------------------------------

    /**
     * Toggle the collapsed state of the app shell. The actual width
     * transition is in CSS — JS just flips the attribute. Persists the
     * choice across reloads via localStorage.
     */
    function toggleSidebar() {
        const shell = document.querySelector('.app-shell');
        if (!shell) return;
        const wasCollapsed = shell.getAttribute('data-collapsed') === 'true';
        shell.setAttribute('data-collapsed', String(!wasCollapsed));
        localStorage.setItem('ev-booking-sidebar-collapsed', String(!wasCollapsed));
    }

    /**
     * Restore the sidebar state on page load. Called once on DOMContentLoaded.
     * Also installs a click handler on the rail so that when it's collapsed,
     * clicking *anywhere* on it expands it — this is the safety net for
     * cases where the hamburger button itself ends up clipped by the
     * narrow rail's overflow:hidden.
     */
    function restoreSidebar() {
        const shell = document.querySelector('.app-shell');
        if (!shell) return;
        const saved = localStorage.getItem('ev-booking-sidebar-collapsed');
        if (saved === 'true') {
            shell.setAttribute('data-collapsed', 'true');
        }

        // Click-to-expand fallback. Only acts when the rail is collapsed,
        // and ignores clicks on real controls (links, buttons) so that
        // sidebar nav icons keep working as nav links.
        const rail = shell.querySelector('.sidebar');
        if (rail) {
            rail.addEventListener('click', (e) => {
                if (shell.getAttribute('data-collapsed') !== 'true') return;
                // Let nav links / buttons (e.g. logout) do their own thing.
                if (e.target.closest('a, button')) return;
                toggleSidebar();
            });
        }
    }

    // ----------------------------------------------------------------------
    // Modals
    // ----------------------------------------------------------------------

    /**
     * Open a modal by id. The modal markup is expected to be in the page
     * already, with display:none... actually no, we use a CSS-driven
     * data-open attribute so the entrance animation runs.
     */
    function openModal(id) {
        const modal = document.getElementById(id);
        if (!modal) return;
        modal.setAttribute('data-open', 'true');
        // Lock body scroll so the page behind doesn't drift while
        // the user reads a modal.
        document.body.style.overflow = 'hidden';
    }

    function closeModal(id) {
        const modal = document.getElementById(id);
        if (!modal) return;
        modal.setAttribute('data-open', 'false');
        document.body.style.overflow = '';
    }

    /**
     * Wire up the standard close behaviours on every modal in the page:
     *   - click outside the card → close
     *   - press Esc → close the topmost open modal
     *   - any [data-modal-close] inside a modal → close it
     */
    function bindModalDismissals() {
        document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
            backdrop.addEventListener('click', (e) => {
                if (e.target === backdrop) closeModal(backdrop.id);
            });
            backdrop.querySelectorAll('[data-modal-close]').forEach((el) => {
                el.addEventListener('click', () => closeModal(backdrop.id));
            });
        });
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            const open = document.querySelector('.modal-backdrop[data-open="true"]');
            if (open) closeModal(open.id);
        });
    }

    // ----------------------------------------------------------------------
    // Toast
    // ----------------------------------------------------------------------

    /**
     * Programmatic toast. Variants: 'success' (default), 'error', 'warning', 'info'.
     * Auto-dismisses after `duration` ms.
     */
    function toast(message, variant = 'success', duration = 3200) {
        let stack = document.querySelector('.toast-stack');
        if (!stack) {
            stack = document.createElement('div');
            stack.className = 'toast-stack';
            document.body.appendChild(stack);
        }
        const t = document.createElement('div');
        t.className = 'toast';
        t.setAttribute('data-variant', variant);
        t.textContent = message;
        stack.appendChild(t);

        setTimeout(() => {
            t.style.transition = 'opacity 200ms, transform 200ms';
            t.style.opacity = '0';
            t.style.transform = 'translateY(8px)';
            setTimeout(() => t.remove(), 220);
        }, duration);
    }

    // ----------------------------------------------------------------------
    // Helpers
    // ----------------------------------------------------------------------

    /** Escape a string for safe interpolation into HTML. */
    function escapeHtml(s) {
        if (s == null) return '';
        return String(s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /** Format an ISO date string as e.g. "Sat, 31 May". */
    function formatDate(iso) {
        if (!iso) return '';
        const d = new Date(iso);
        return d.toLocaleDateString(undefined, {
            weekday: 'short', day: 'numeric', month: 'short',
        });
    }

    /** Format a HH:mm string back to itself (placeholder for future i18n). */
    function formatTime(hhmm) {
        return hhmm || '';
    }

    /**
     * Today's date in LOCAL time, formatted as YYYY-MM-DD.
     *
     * Why not `new Date().toISOString().slice(0,10)`? Because that returns
     * the UTC date. For users east of UTC late at night, or west of UTC
     * early in the morning, the UTC date is yesterday or tomorrow — which
     * is the wrong answer for an availability calendar that the user
     * thinks of in their own local time.
     */
    function localTodayISO() {
        const d = new Date();
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    // ----------------------------------------------------------------------
    // Boot
    // ----------------------------------------------------------------------

    document.addEventListener('DOMContentLoaded', () => {
        restoreSidebar();
        bindModalDismissals();
    });

    // Expose a small public API. No globals other than this single
    // namespace.
    window.UI = {
        toggleSidebar,
        openModal,
        closeModal,
        toast,
        escapeHtml,
        formatDate,
        formatTime,
        localTodayISO,
    };
})();
