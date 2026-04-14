/**
 * project-details.js
 * ─────────────────────────────────────────────
 * Handles the Project Details page (project-details.html).
 * Reads the project ID from the URL query string (?id=...) and
 * fetches + displays all details for that specific project.
 *
 * Also fetches:
 *  - The manager's name (from the Employee API)
 *  - The client's name (from DummyJSON)
 *
 * Dependencies:
 *  - auth.js : getAuthToken() for Authorization headers
 *  - Bootstrap 5 (for badge styling)
 */

// ─────────────────────────────────────────────
// API ENDPOINTS
// Uses constants from api-config.js (loaded in HTML)
// ─────────────────────────────────────────────

// ─────────────────────────────────────────────
// PAGE LOAD — READ URL PARAM & FETCH PROJECT
// ─────────────────────────────────────────────

/**
 * Runs when the page finishes loading.
 * Reads the project ID from the URL (e.g., project-details.html?id=42)
 * and kicks off the data fetch.
 */
document.addEventListener('DOMContentLoaded', async () => {
    // Parse the URL query string to get the project ID
    const urlParams = new URLSearchParams(window.location.search);
    const projectId = urlParams.get('id');

    if (!projectId) {
        // No ID in URL — redirect back to the projects list
        alert("No project ID specified.");
        window.location.href = 'project.html';
        return;
    }

    await loadProjectDetails(projectId);
});

// ─────────────────────────────────────────────
// LOAD & DISPLAY PROJECT DETAILS
// ─────────────────────────────────────────────

/**
 * loadProjectDetails(id)
 * Fetches the project from the API by ID and populates all the detail fields on the page.
 * Also triggers separate fetches for the manager name and client name.
 *
 * @param {string|number} id - The project ID from the URL
 */
async function loadProjectDetails(id) {
    const loadingEl = document.getElementById('loading');       // Spinner shown while loading
    const contentEl = document.getElementById('projectDetails'); // Main content (hidden until loaded)

    try {
        const response = await fetch(`${PROJECT_GET_BY_ID_API}?id=${id}`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            }
        });

        if (response.ok) {
            const data = await response.json();
            // Handle different API response shapes
            let project = data.data || data.result || data;

            // ── Basic Info ──
            document.getElementById('detailName').textContent = project.name;
            document.getElementById('detailDescription').textContent = project.description || 'No description provided.';

            // ── Status Badge ──
            const statusEl = document.getElementById('detailStatus');
            statusEl.textContent = capitalize(project.status);
            statusEl.className = `badge rounded-pill fs-6 px-3 py-2 ${getStatusClass(project.status)}`;

            // ── Dates ──
            document.getElementById('detailStartDate').textContent = formatDate(project.startDate);
            document.getElementById('detailDueDate').textContent = formatDate(project.dueDate);

            // ── Client Name ──
            // Fetched separately from DummyJSON (async, updates the DOM when ready)
            const clientId = project.clientId;
            if (clientId) {
                fetchClientName(clientId);
            } else {
                document.getElementById('detailClient').textContent = 'No Client Assigned';
            }

            // ── Manager Name ──
            // Fetched separately from the Employee API (async, updates the DOM when ready)
            const managerId = project.managerEmployeeId || project.ManagerEmployeeId;
            if (managerId) {
                fetchManagerName(managerId);
            }

            // Hide the loading spinner and show the content
            loadingEl.classList.add('d-none');
            contentEl.classList.remove('d-none');

        } else {
            loadingEl.innerHTML = `<div class="text-danger">Failed to load project details.</div>`;
        }
    } catch (error) {
        console.error(error);
        loadingEl.innerHTML = `<div class="text-danger">Error loading project.</div>`;
    }
}

// ─────────────────────────────────────────────
// FETCH MANAGER NAME
// ─────────────────────────────────────────────

/**
 * fetchManagerName(managerId)
 * Fetches the manager's full name from the Employee API and updates the DOM.
 * Falls back to showing the ID if the fetch fails.
 *
 * @param {string|number} managerId - The employee ID of the project manager
 */
async function fetchManagerName(managerId) {
    try {
        const response = await fetch(`${EMPLOYEE_GET_BY_ID_API}?EmployeeId=${managerId}`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            }
        });

        if (response.ok) {
            const data = await response.json();
            let manager = data.data || data;

            // get-by-id should return one record, but handle array just in case
            if (Array.isArray(manager)) manager = manager[0];

            if (manager) {
                const firstName = manager.firstName || manager.FirstName || '';
                const lastName = manager.lastName || manager.LastName || '';

                // Update the manager name and the avatar initial
                document.getElementById('detailManager').textContent = `${firstName} ${lastName}`;
                document.getElementById('managerInitial').textContent = (firstName || 'U').charAt(0).toUpperCase();
            } else {
                document.getElementById('detailManager').textContent = `Manager ID: ${managerId}`;
            }
        } else {
            document.getElementById('detailManager').textContent = `Manager ID: ${managerId}`;
        }
    } catch (e) {
        console.warn("Could not fetch manager details", e);
        document.getElementById('detailManager').textContent = `Manager ID: ${managerId}`;
    }
}

// ─────────────────────────────────────────────
// FETCH CLIENT NAME
// ─────────────────────────────────────────────

/**
 * fetchClientName(clientId)
 * Fetches the client's full name from DummyJSON and updates the DOM.
 * Falls back to showing the ID if the fetch fails.
 *
 * @param {string|number} clientId - The client's user ID from DummyJSON
 */
async function fetchClientName(clientId) {
    try {
        // DummyJSON: GET /users/{id} returns a single user object
        const response = await fetch(`${CLIENT_API}/${clientId}`);
        if (response.ok) {
            const client = await response.json();
            document.getElementById('detailClient').textContent = `${client.firstName} ${client.lastName}`;
        } else {
            document.getElementById('detailClient').textContent = `Client ID: ${clientId}`;
        }
    } catch (e) {
        console.warn("Could not fetch client details", e);
        document.getElementById('detailClient').textContent = `Client ID: ${clientId}`;
    }
}

// ─────────────────────────────────────────────
// UTILITY FUNCTIONS
// ─────────────────────────────────────────────

/**
 * formatDate(dateString)
 * Converts an ISO date string into a readable format like "February 18, 2026".
 * Returns '-' if no date is provided or the date is invalid.
 *
 * @param {string} dateString - ISO date string from the API
 * @returns {string} Formatted date or '-'
 */
function formatDate(dateString) {
    if (!dateString) return '-';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '-'; // Guard against invalid dates
    return date.toLocaleDateString('en-US', {
        year: 'numeric', month: 'long', day: 'numeric'
    });
}

/**
 * capitalize(str)
 * Capitalizes the first letter of a string.
 * e.g. "active" → "Active"
 *
 * @param {string} str
 * @returns {string}
 */
function capitalize(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * getStatusClass(status)
 * Maps a project status string to a Bootstrap badge color class.
 *
 * @param {string} status - e.g. "active", "completed", "paused"
 * @returns {string} Bootstrap class string
 */
function getStatusClass(status) {
    switch (status) {
        case 'active': return 'bg-success-subtle text-success';
        case 'completed': return 'bg-primary-subtle text-primary';
        case 'paused': return 'bg-warning-subtle text-warning';
        default: return 'bg-secondary text-white';
    }
}
