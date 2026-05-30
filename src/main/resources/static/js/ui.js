/* 
   ui.js for UI primitives shared across pages 
*/

(function () {
    'use strict';
 
    function toggleSidebar() {
        const shell = document.querySelector('.app-shell');
        if (!shell) return;
        const wasCollapsed = shell.getAttribute('data-collapsed') === 'true';
        shell.setAttribute('data-collapsed', String(!wasCollapsed));
        localStorage.setItem('ev-booking-sidebar-collapsed', String(!wasCollapsed));
    }
 
    function restoreSidebar() {
        const shell = document.querySelector('.app-shell');
        if (!shell) return;
        const saved = localStorage.getItem('ev-booking-sidebar-collapsed');
        if (saved === 'true') {
            shell.setAttribute('data-collapsed', 'true');
        }

        // Click-to-expand fallback
        const rail = shell.querySelector('.sidebar');
        if (rail) {
            rail.addEventListener('click', (e) => {
                if (shell.getAttribute('data-collapsed') !== 'true') return; 
                if (e.target.closest('a, button')) return;
                toggleSidebar();
            });
        }
    }
 
    // Modals 

    function openModal(id) {
        const modal = document.getElementById(id);
        if (!modal) return;
        modal.setAttribute('data-open', 'true');
        // Lock body scroll so the page behind doesn't drift while the user reads a modal.
        document.body.style.overflow = 'hidden';
    }

    function closeModal(id) {
        const modal = document.getElementById(id);
        if (!modal) return;
        modal.setAttribute('data-open', 'false');
        document.body.style.overflow = '';
    }
 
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
 
    // Toasts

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
 
    // Helpers 

    function escapeHtml(s) {
        if (s == null) return '';
        return String(s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }
 
    function formatDate(iso) {
        if (!iso) return '';
        const d = new Date(iso);
        return d.toLocaleDateString(undefined, {
            weekday: 'short', day: 'numeric', month: 'short',
        });
    }
 
    function formatTime(hhmm) {
        return hhmm || '';
    }
 
    function localTodayISO() {
        const d = new Date();
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }
 
    document.addEventListener('DOMContentLoaded', () => {
        restoreSidebar();
        bindModalDismissals();
    });
 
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
