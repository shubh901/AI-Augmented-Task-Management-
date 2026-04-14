/**
 * searchable-dropdown.js
 * ─────────────────────────────────────────────
 * A GENERIC, REUSABLE searchable dropdown component with infinite scroll and caching.
 *
 * This single file replaces the old manager-dropdown.js AND client-dropdown.js.
 * Instead of writing a new file for every dropdown, you call createSearchableDropdown()
 * with a configuration object describing the specific dropdown you need.
 *
 * Usage:
 *   const myDropdown = createSearchableDropdown({ ...config });
 *   myDropdown.init();    // Load data and set up scroll observer
 *   myDropdown.reset();   // Clear selection (call when opening modal)
 *   myDropdown.select(id, name); // Programmatically select a value (call when editing)
 *
 * Config object shape:
 * {
 *   // DOM element IDs
 *   containerId:   string  — scrollable <li> that wraps the list (for IntersectionObserver)
 *   listId:        string  — <div> where list items are rendered
 *   sentinelId:    string  — ID for the invisible scroll-trigger element (auto-created)
 *   searchInputId: string  — <input> for typing a search query
 *   hiddenInputId: string  — hidden <input> that stores the selected ID (sent with form)
 *   buttonTextId:  string  — <span> inside the dropdown button that shows the selected name
 *   defaultText:   string  — placeholder text shown when nothing is selected
 *
 *   // Data fetching
 *   pageSize:      number  — how many items to load per API request
 *   requiresAuth:  boolean — whether to include Authorization header
 *   fetchUrl:      function(searchQuery, skip, take) => string
 *                           — builds the API URL for a given search + pagination state
 *   mapRecord:     function(rawItem) => { id, name }
 *                           — normalizes a raw API record into { id, name }
 *   extractRecords: function(responseData) => Array
 *                           — extracts the records array from the API response body
 *   hasMoreCheck:  function(records, data, skip, take) => boolean
 *                           — returns true if there are more pages to load
 * }
 *
 * Dependencies:
 *   - auth.js      : getAuthToken() — only used if requiresAuth is true
 *   - api-config.js: API URL constants used inside the fetchUrl functions you pass in
 */

/**
 * createSearchableDropdown(config)
 * Factory function — creates and returns a self-contained dropdown instance.
 * Each instance has its own isolated state, so multiple dropdowns on the same
 * page don't interfere with each other.
 *
 * @param {Object} config - Configuration object (see file header for full shape)
 * @returns {{ init, reset, select }} - Public API for the dropdown instance
 */
function createSearchableDropdown(config) {

    // ─────────────────────────────────────────────
    // INSTANCE STATE
    // Each call to createSearchableDropdown() gets its own private copy of this state.
    // ─────────────────────────────────────────────
    const state = {
        items: [],    // Array of { id, name } objects currently loaded
        currentPage: 1,     // Current page number (1-indexed)
        hasMore: true,  // Whether there are more pages to load from the API
        searchQuery: '',    // Current search text typed by the user
        selected: null,  // Currently selected item: { id, name } or null
        isLoading: false, // Prevents multiple simultaneous API calls
        observer: null,  // IntersectionObserver instance for infinite scroll
        cache: {}     // Cache: { 'searchQuery_page': { records, hasMore } }
    };

    // ─────────────────────────────────────────────
    // PRIVATE: SETUP INFINITE SCROLL
    // ─────────────────────────────────────────────

    /**
     * _setupInfiniteScroll()
     * Creates a sentinel element at the bottom of the list and observes it.
     * When the sentinel scrolls into view, the next page is loaded automatically.
     */
    function _setupInfiniteScroll() {
        const container = document.getElementById(config.containerId);
        if (!container) return;

        // Create the sentinel element if it doesn't exist yet
        let sentinel = document.getElementById(config.sentinelId);
        if (!sentinel) {
            sentinel = document.createElement('div');
            sentinel.id = config.sentinelId;
            sentinel.className = 'p-1'; // Minimal height so it can be observed
            container.appendChild(sentinel);
        }

        // Disconnect any previous observer to avoid duplicates on re-init
        if (state.observer) state.observer.disconnect();

        // Watch the sentinel — when it becomes visible, load the next page
        state.observer = new IntersectionObserver((entries) => {
            if (entries[0].isIntersecting && !state.isLoading && state.hasMore) {
                _load(state.currentPage + 1, true); // Append next page
            }
        }, {
            root: container, // Scroll root is the dropdown container, not the window
            threshold: 0.1        // Trigger when 10% of sentinel is visible
        });

        state.observer.observe(sentinel);
    }

    // ─────────────────────────────────────────────
    // PRIVATE: LOAD DATA FROM API (or Cache)
    // ─────────────────────────────────────────────

    /**
     * _load(page, append)
     * Fetches a page of items from the API (or cache).
     * Updates state and re-renders the list.
     *
     * @param {number}  page   - Page number to load (1-indexed)
     * @param {boolean} append - true = add to existing list, false = replace list
     */
    async function _load(page = 1, append = false) {
        if (state.isLoading) return;           // Already loading — skip
        if (page > 1 && !state.hasMore) return; // No more pages — skip

        state.isLoading = true;
        state.currentPage = page;

        // Build a unique cache key for this search + page combination
        // e.g., "john_2" or "_1" (empty search, page 1)
        const cacheKey = `${state.searchQuery.trim()}_${page}`;
        const listEl = document.getElementById(config.listId);

        // ── Cache Hit ──
        if (state.cache[cacheKey]) {
            const cached = state.cache[cacheKey];
            state.hasMore = cached.hasMore;
            state.items = append ? [...state.items, ...cached.records] : cached.records;
            _render(append);
            state.isLoading = false;
            return;
        }

        // ── Loading Indicators ──
        if (!append && listEl) {
            listEl.innerHTML = '<div class="p-3 text-center text-muted small"><div class="spinner-border spinner-border-sm text-primary" role="status"></div> Loading...</div>';
        }
        const sentinel = document.getElementById(config.sentinelId);
        if (append && sentinel) {
            sentinel.innerHTML = '<div class="text-center small text-muted"><div class="spinner-border spinner-border-sm" role="status"></div></div>';
        }

        try {
            // Calculate skip offset for the API
            const skip = (page - 1) * config.pageSize;
            const take = config.pageSize;

            // Build the URL using the caller-provided function
            const url = config.fetchUrl(state.searchQuery, skip, take);

            // Build request headers
            const headers = { 'Content-Type': 'application/json' };
            if (config.requiresAuth) {
                headers['Authorization'] = `Bearer ${getAuthToken()}`;
            }

            const response = await fetch(url, { method: 'GET', headers });

            if (response.ok) {
                const data = await response.json();

                // Extract records using the caller-provided function
                let records = config.extractRecords(data);

                // Normalize each record to { id, name } using the caller-provided mapper
                records = records.map(config.mapRecord);

                // Check if there are more pages
                const hasMore = config.hasMoreCheck(records, data, skip, take);
                state.hasMore = hasMore;

                // Save to cache
                state.cache[cacheKey] = { records, hasMore };

                // Update state
                state.items = append ? [...state.items, ...records] : records;

                _render(append);
            } else {
                console.error(`[searchable-dropdown] Failed to load: ${url}`);
                if (!append && listEl) listEl.innerHTML = '<div class="p-3 text-center text-danger small">Failed to load</div>';
            }
        } catch (e) {
            console.error('[searchable-dropdown] Error:', e);
        } finally {
            state.isLoading = false;
            if (sentinel) sentinel.innerHTML = ''; // Clear bottom spinner
        }
    }

    // ─────────────────────────────────────────────
    // PRIVATE: RENDER LIST ITEMS
    // ─────────────────────────────────────────────

    /**
     * _render(append)
     * Renders the current items into the dropdown list.
     * When appending, only renders the newly loaded items (optimization).
     *
     * @param {boolean} append - true = only render new items, false = render all
     */
    function _render(append = false) {
        const container = document.getElementById(config.listId);
        if (!container) return;

        if (!append) container.innerHTML = ''; // Clear for fresh render

        if (state.items.length === 0 && !append) {
            container.innerHTML = '<div class="p-3 text-center text-muted small">No results found</div>';
            return;
        }

        const fragment = document.createDocumentFragment(); // Batch DOM writes

        // When appending, only render the items from the new page onwards
        const startIndex = append ? (state.currentPage - 1) * config.pageSize : 0;
        const newItems = state.items.slice(startIndex);

        newItems.forEach(item => {
            const el = document.createElement('a');
            el.href = '#';
            // Highlight the currently selected item
            el.className = `list-group-item list-group-item-action border-0 px-3 py-2 small ${state.selected && state.selected.id == item.id ? 'active' : ''}`;
            el.textContent = item.name;

            el.onclick = (e) => {
                e.preventDefault();
                _select(item.id, item.name); // Select this item on click
            };
            fragment.appendChild(el);
        });

        container.appendChild(fragment);
    }

    // ─────────────────────────────────────────────
    // PRIVATE: SELECT AN ITEM
    // ─────────────────────────────────────────────

    /**
     * _select(id, name)
     * Updates the hidden input, button label, and internal state when an item is selected.
     *
     * @param {string|number} id   - The item's ID (stored in the hidden form input)
     * @param {string}        name - The item's display name (shown in the button)
     */
    function _select(id, name) {
        const hiddenInput = document.getElementById(config.hiddenInputId);
        const buttonText = document.getElementById(config.buttonTextId);
        if (hiddenInput) hiddenInput.value = id;
        if (buttonText) buttonText.textContent = name;
        state.selected = { id, name };

        // Close the Bootstrap dropdown by calling hide() on the toggle button
        // The toggle button is the nearest [data-bs-toggle="dropdown"] ancestor
        // of the button text span.
        const toggleBtn = buttonText && buttonText.closest('.dropdown')
            && buttonText.closest('.dropdown').querySelector('[data-bs-toggle="dropdown"]');
        if (toggleBtn && window.bootstrap) {
            const bsDropdown = bootstrap.Dropdown.getInstance(toggleBtn);
            if (bsDropdown) bsDropdown.hide();
        }
    }

    // ─────────────────────────────────────────────
    // PRIVATE: FILTER (triggered by search input)
    // ─────────────────────────────────────────────

    /**
     * _filter()
     * Resets pagination and reloads from page 1 with the current search query.
     * Called whenever the user types in the search box.
     */
    function _filter() {
        state.hasMore = true;
        state.items = [];
        _load(1, false);
    }

    // ─────────────────────────────────────────────
    // PUBLIC API
    // These are the methods returned to the caller.
    // ─────────────────────────────────────────────

    return {

        /**
         * init()
         * Sets up the search input listener, initializes infinite scroll,
         * and loads the first page of items.
         * Call this once when the page loads.
         */
        async init() {
            const searchInput = document.getElementById(config.searchInputId);
            if (searchInput) {
                searchInput.addEventListener('input', (e) => {
                    state.searchQuery = e.target.value.toLowerCase();
                    _filter();
                });
            }
            _setupInfiniteScroll();
            await _load(1, false);
        },

        /**
         * reset()
         * Clears the current selection and reloads the initial list.
         * Call this when opening the Add/Edit modal to start fresh.
         */
        reset() {
            const hiddenInput = document.getElementById(config.hiddenInputId);
            const buttonText = document.getElementById(config.buttonTextId);
            const searchInput = document.getElementById(config.searchInputId);

            if (hiddenInput) hiddenInput.value = '';
            if (buttonText) buttonText.textContent = config.defaultText;
            if (searchInput) searchInput.value = '';

            state.searchQuery = '';
            state.currentPage = 1;
            state.selected = null;
            state.hasMore = true;
            state.items = [];

            _load(1, false); // Reload the initial list
        },

        /**
         * select(id, name)
         * Programmatically selects an item (e.g., when pre-filling the Edit modal).
         *
         * @param {string|number} id   - The item's ID
         * @param {string}        name - The item's display name
         */
        select(id, name) {
            _select(id, name);
        }
    };
}

// ═══════════════════════════════════════════════════════════════════════
// DROPDOWN INSTANCES
// Create one instance per dropdown, each with its own config.
// To add a new dropdown in the future, just add another block here.
// ═══════════════════════════════════════════════════════════════════════

// ─────────────────────────────────────────────
// MANAGER DROPDOWN
// Fetches employees from the internal HR API (requires auth).
// ─────────────────────────────────────────────
const managerDropdownInstance = createSearchableDropdown({
    // DOM IDs
    containerId: 'managerListContainer',
    listId: 'managerList',
    sentinelId: 'manager-sentinel',
    searchInputId: 'managerSearchInput',
    hiddenInputId: 'projectManagerId',
    buttonTextId: 'managerDropdownText',
    defaultText: 'Select Manager',

    // Pagination
    pageSize: 5,
    requiresAuth: true, // Needs Authorization: Bearer <token>

    // Build the API URL for a given search + page
    fetchUrl: (search, skip, take) => {
        let url = `${PROJECT_EMPLOYEE_API}?skip=${skip}&take=${take}`;
        if (search) url += `&search=${encodeURIComponent(search)}`;
        return url;
    },

    // Extract the records array from the API response
    extractRecords: (data) => {
        if (Array.isArray(data)) return data;
        if (data.data?.records) return data.data.records;
        if (data.data && Array.isArray(data.data)) return data.data;
        if (data.result && Array.isArray(data.result)) return data.result;
        return [];
    },

    // Normalize a raw employee object to { id, name }
    mapRecord: (user) => ({
        id: (user.id || '').toString(),
        name: `${user.firstName || user.FirstName || ''} ${user.lastName || user.LastName || ''}`.trim()
    }),

    // More pages exist if we got a full page of results
    hasMoreCheck: (records, _data, _skip, take) => records.length >= take
});

// ─────────────────────────────────────────────
// CLIENT DROPDOWN
// Fetches users from DummyJSON (public API, no auth needed).
// ─────────────────────────────────────────────
const clientDropdownInstance = createSearchableDropdown({
    // DOM IDs
    containerId: 'clientListContainer',
    listId: 'clientList',
    sentinelId: 'client-sentinel',
    searchInputId: 'clientSearchInput',
    hiddenInputId: 'projectClientId',
    buttonTextId: 'clientDropdownText',
    defaultText: 'Select Client',

    // Pagination
    pageSize: 10,
    requiresAuth: false, // DummyJSON is a public API — no auth header needed

    // Build the API URL — DummyJSON uses /users/search?q=... for search
    fetchUrl: (search, skip, take) => {
        if (search) {
            return `${CLIENT_API}/search?q=${encodeURIComponent(search)}&limit=${take}&skip=${skip}`;
        }
        return `${CLIENT_API}?limit=${take}&skip=${skip}`;
    },

    // DummyJSON returns { users: [...], total, skip, limit }
    extractRecords: (data) => data.users || [],

    // Normalize a DummyJSON user to { id, name }
    mapRecord: (user) => ({
        id: user.id,
        name: `${user.firstName} ${user.lastName}`
    }),

    // More pages exist if we haven't reached the total count yet
    hasMoreCheck: (records, data, skip, take) => {
        if (records.length < take) return false;
        if (data.total && (skip + take) >= data.total) return false;
        return true;
    }
});

// ─────────────────────────────────────────────
// COMPATIBILITY SHIMS
// projects.js calls initManagerDropdown(), resetManagerDropdown(), selectManager() etc.
// These thin wrappers keep projects.js working without any changes.
// ─────────────────────────────────────────────

/** Called by projects.js init() — starts the manager dropdown */
function initManagerDropdown() { return managerDropdownInstance.init(); }

/** Called by projects.js openAddProjectModal() and editProject() */
function resetManagerDropdown() { managerDropdownInstance.reset(); }

/** Called by projects.js editProject() to pre-fill the manager */
function selectManager(id, name) { managerDropdownInstance.select(id, name); }

/** Called by projects.js init() — starts the client dropdown */
function initClientDropdown() { return clientDropdownInstance.init(); }

/** Called by projects.js openAddProjectModal() and editProject() */
function resetClientDropdown() { clientDropdownInstance.reset(); }

/** Called by projects.js editProject() to pre-fill the client */
function selectClient(id, name) { clientDropdownInstance.select(id, name); }

// ─────────────────────────────────────────────
// ASSIGNEE DROPDOWN (Task modal on dashboard.html)
// Fetches employees from the internal HR API (same source as manager dropdown).
// ─────────────────────────────────────────────
const assigneeDropdownInstance = createSearchableDropdown({
    // DOM IDs (match the new markup in dashboard.html)
    containerId: 'taskAssigneeListContainer',
    listId: 'taskAssigneeList',
    sentinelId: 'taskAssignee-sentinel',
    searchInputId: 'taskAssigneeSearch',
    hiddenInputId: 'taskAssigneeId',
    buttonTextId: 'taskAssigneeText',
    defaultText: 'Select Assignee',

    // Pagination — 10 per page as the user requested
    pageSize: 10,
    requiresAuth: true, // Needs Authorization: Bearer <token>

    // Build the API URL for a given search + page
    fetchUrl: (search, skip, take) => {
        let url = `${PROJECT_EMPLOYEE_API}?skip=${skip}&take=${take}`;
        if (search) url += `&search=${encodeURIComponent(search)}`;
        return url;
    },

    // Extract the records array from the API response (same shape as manager dropdown)
    extractRecords: (data) => {
        if (Array.isArray(data)) return data;
        if (data.data?.records) return data.data.records;
        if (data.data && Array.isArray(data.data)) return data.data;
        if (data.result && Array.isArray(data.result)) return data.result;
        return [];
    },

    // Normalize a raw employee object to { id, name }
    mapRecord: (emp) => ({
        id: (emp.id || '').toString(),
        name: `${emp.firstName || emp.FirstName || ''} ${emp.lastName || emp.LastName || ''}`.trim()
    }),

    // More pages exist if we got a full page of results
    hasMoreCheck: (records, _data, _skip, take) => records.length >= take
});

/** Called by app.js init() — starts the assignee dropdown */
function initAssigneeDropdown() { return assigneeDropdownInstance.init(); }

/** Called by app.js openAddTaskModal() and editTask() — resets selection and reloads list */
function resetAssigneeDropdown() { assigneeDropdownInstance.reset(); }

/** Called by app.js editTask() — pre-fills the selected assignee when editing a task */
function selectAssignee(id, name) { assigneeDropdownInstance.select(id, name); }

