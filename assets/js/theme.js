/**
 * theme.js
 * ─────────────────────────────────────────────
 * Handles the dark/light mode toggle for the entire app.
 *
 * How it works:
 *  1. On page load, reads the saved preference from localStorage.
 *  2. Applies it immediately (before paint) to avoid a flash of wrong theme.
 *  3. The toggle button switches between themes and saves the new preference.
 *
 * The theme is applied by setting data-bs-theme="dark" on <html>.
 * Bootstrap 5.3 reads this attribute and switches its own components automatically.
 * Our custom CSS variables in style.css also respond to this attribute.
 */

(function () {
    // ── Apply saved theme immediately on script load ──
    // This runs before DOMContentLoaded to prevent a white flash in dark mode.
    const saved = localStorage.getItem('theme') || 'light';
    document.documentElement.setAttribute('data-bs-theme', saved);

    // ── Wire up the toggle button once the DOM is ready ──
    document.addEventListener('DOMContentLoaded', () => {
        const btn = document.getElementById('darkModeToggle');
        const icon = document.getElementById('darkModeIcon');
        if (!btn) return; // Guard: button may not exist on every page

        // Set the initial icon to match the current theme
        _updateIcon(icon, saved);

        btn.addEventListener('click', () => {
            // Read current theme and flip it
            const current = document.documentElement.getAttribute('data-bs-theme');
            const next = current === 'dark' ? 'light' : 'dark';

            // Apply and save
            document.documentElement.setAttribute('data-bs-theme', next);
            localStorage.setItem('theme', next);

            // Update the icon
            _updateIcon(icon, next);
        });
    });

    /**
     * _updateIcon(iconEl, theme)
     * Switches the Material Icon between sun (light) and moon (dark).
     *
     * @param {HTMLElement} iconEl - The <span class="material-icons-round"> element
     * @param {string}      theme  - 'light' or 'dark'
     */
    function _updateIcon(iconEl, theme) {
        if (!iconEl) return;
        iconEl.textContent = theme === 'dark' ? 'light_mode' : 'dark_mode';
        iconEl.title = theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';
    }
})();
