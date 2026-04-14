/**
 * projects.js
 * ─────────────────────────────────────────────
 * Handles all Project Management logic on the Projects page:
 *  - Loading and displaying projects from the API
 *  - Searching and sorting the project list
 *  - Adding new projects (POST)
 *  - Editing existing projects (PUT)
 *  - Deleting projects (DELETE)
 *  - Manager and Client dropdown integration
 *
 * Dependencies:
 *  - api-config.js  : All API endpoint constants
 *  - auth.js        : getAuthToken() for Authorization headers
 *  - manager-dropdown.js : initManagerDropdown(), resetManagerDropdown(), selectManager()
 *  - client-dropdown.js  : initClientDropdown(), resetClientDropdown(), selectClient()
 *  - Bootstrap 5    : Modal component
 */

// ─────────────────────────────────────────────
// STATE VARIABLES
// ─────────────────────────────────────────────

let projects = [];          // Array of project objects loaded from the API
let editingProjectId = null; // ID of the project being edited (null = adding new)
let projectModalBS = null;   // Bootstrap Modal instance for the Add/Edit Project modal

// ─────────────────────────────────────────────
// DOM ELEMENT REFERENCES
// ─────────────────────────────────────────────

const projectListContainer = document.getElementById('projectListContainer'); // Grid where project cards are rendered
const projectForm = document.getElementById('projectForm');           // The Add/Edit project form
const addProjectBtn = document.getElementById('addProjectBtn');         // "New Project" button
const searchInput = document.getElementById('searchInput');           // Search box
const sortBySelect = document.getElementById('sortBy');                // Sort dropdown (Date / Name / Recent)
const emptyStateInfo = document.getElementById('emptyState');            // "No projects found" message

// ─────────────────────────────────────────────
// INITIALIZATION
// ─────────────────────────────────────────────

/**
 * init()
 * Entry point — called when the page loads.
 * Sets up the Bootstrap modal, loads projects, initializes dropdowns, and attaches event listeners.
 */
function init() {
    // Set up the Bootstrap Modal so we can show/hide it programmatically
    const modalEl = document.getElementById('projectModal');
    if (modalEl) {
        projectModalBS = new bootstrap.Modal(modalEl);
    }

    // Default the start date field to today
    const dateInput = document.getElementById('projectStartDate');
    if (dateInput) dateInput.valueAsDate = new Date();

    loadProjects();          // Fetch projects from API
    initManagerDropdown();   // Set up the manager search dropdown (from manager-dropdown.js)
    initClientDropdown();    // Set up the client search dropdown (from client-dropdown.js)
    renderProjects();        // Render the (initially empty) list
    setupEventListeners();   // Attach button/input listeners
}

// ─────────────────────────────────────────────
// LOAD PROJECTS FROM API
// ─────────────────────────────────────────────

/**
 * loadProjects()
 * Fetches all projects from the API (up to 100, sorted by newest first).
 * Stores them in the `projects` array and re-renders the list.
 */
async function loadProjects() {
    try {
        const response = await fetch(`${PROJECT_GET_BY_QUERY_API}?page=1&pageSize=100&sortColumn=createdDate&sortOrder=desc`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            }
        });

        if (response.ok) {
            const data = await response.json();

            // Handle different API response shapes
            if (Array.isArray(data)) projects = data;
            else if (data.data?.records) projects = data.data.records;
            else if (data.data && Array.isArray(data.data)) projects = data.data;
            else projects = [];

            renderProjects(); // Redraw the project cards
        } else {
            console.error("Failed to load projects");
        }
    } catch (error) {
        console.error("Error loading projects:", error);
    }
}

// ─────────────────────────────────────────────
// RENDER PROJECT CARDS
// ─────────────────────────────────────────────

/**
 * renderProjects()
 * Reads the global `projects` array, applies search filter and sort,
 * then renders each project as a Bootstrap card in the grid.
 * Clicking a card navigates to the project details page.
 */
function renderProjects() {
    projectListContainer.innerHTML = ''; // Clear existing cards

    let filteredProjects = [...projects]; // Work on a copy so original isn't mutated

    // ── Search Filter ──
    // Filter by project name or description (case-insensitive)
    const searchText = searchInput.value.toLowerCase();
    if (searchText) {
        filteredProjects = filteredProjects.filter(p =>
            p.name.toLowerCase().includes(searchText) ||
            (p.description && p.description.toLowerCase().includes(searchText))
        );
    }

    // ── Sorting ──
    const sortValue = sortBySelect.value;
    filteredProjects.sort((a, b) => {
        if (sortValue === 'date') {
            // Sort by due date (earliest first)
            return new Date(a.dueDate) - new Date(b.dueDate);
        } else if (sortValue === 'name') {
            // Sort alphabetically by name
            return a.name.localeCompare(b.name);
        } else {
            // Default: most recently added first (by ID, descending)
            return b.id - a.id;
        }
    });

    // Show "No projects" message if nothing matches
    if (filteredProjects.length === 0) {
        if (emptyStateInfo) emptyStateInfo.classList.remove('d-none');
        return;
    }
    if (emptyStateInfo) emptyStateInfo.classList.add('d-none');

    // Build a card for each project
    filteredProjects.forEach(project => {
        const col = document.createElement('div');
        col.className = 'col-md-6 col-lg-4';

        // Map status string → Bootstrap badge color class
        const status = project.status ? project.status.toLowerCase() : 'active';
        let statusClass = 'bg-secondary text-white';
        if (status === 'active') statusClass = 'bg-success-subtle text-success';
        if (status === 'completed') statusClass = 'bg-primary-subtle text-primary';
        if (status === 'paused') statusClass = 'bg-warning-subtle text-warning';

        // Calculate how many days until the due date (negative = overdue)
        const daysLeft = getDaysDifference(new Date(), new Date(project.dueDate));
        let daysText = daysLeft < 0 ? 'Overdue' : `${daysLeft} days left`;
        let daysClass = daysLeft < 0 ? 'text-danger' : 'text-muted';

        // Build the card HTML.
        // Clicking the card goes to project-details.html with the project ID in the URL.
        // The "⋮" menu (more_vert) lets the user Edit or Delete without navigating away.
        col.innerHTML = `
            <div class="card h-100 border-0 shadow-sm project-card" onclick="location.href='project-details.html?id=${project.id}'" style="cursor: pointer;">
                <div class="card-body p-4">
                    <div class="d-flex justify-content-between align-items-start mb-3">
                        <div class="rounded-circle bg-light d-flex align-items-center justify-content-center" style="width: 48px; height: 48px;">
                            <span class="material-icons-round text-primary">folder</span>
                        </div>
                        <!-- Stop click propagation so the dropdown doesn't navigate to details -->
                        <div class="dropdown" onclick="event.stopPropagation()">
                             <button class="btn btn-link text-muted p-0" type="button" data-bs-toggle="dropdown" aria-expanded="false">
                                <span class="material-icons-round">more_vert</span>
                            </button>
                            <ul class="dropdown-menu dropdown-menu-end shadow border-0">
                                <li><a class="dropdown-item" href="#" onclick="editProject(${project.id}); return false;">Edit</a></li>
                                <li><a class="dropdown-item text-danger" href="#" onclick="confirmDelete(${project.id}); return false;">Delete</a></li>
                            </ul>
                        </div>
                    </div>
                    
                    <h5 class="fw-bold mb-1 text-truncate">${project.name}</h5>
                    <p class="text-muted small mb-3 text-truncate">${project.description || 'No description'}</p>
                    
                    <div class="mb-3">
                         <span class="badge rounded-pill ${statusClass} px-3 py-2 fw-normal">${capitalize(status)}</span>
                    </div>

                    <div class="d-flex align-items-center justify-content-between pt-3 border-top">
                        <div class="d-flex -space-x-2">
                            <!-- Avatar: shows first letter of project name -->
                             <div class="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center border border-white" style="width: 32px; height: 32px; font-size: 0.8rem;">
                                ${(project.name || 'P').charAt(0).toUpperCase()}
                            </div>
                        </div>
                        <div class="d-flex align-items-center gap-1 ${daysClass}">
                            <span class="material-icons-round fs-6">schedule</span>
                            <small class="fw-medium">${daysText}</small>
                        </div>
                    </div>
                </div>
            </div>
        `;
        projectListContainer.appendChild(col);
    });
}

// ─────────────────────────────────────────────
// ADD / EDIT PROJECT MODAL
// ─────────────────────────────────────────────

/**
 * openAddProjectModal()
 * Resets the form and opens the modal in "Add New Project" mode.
 */
function openAddProjectModal() {
    editingProjectId = null; // No project being edited — this is a new one
    document.getElementById('modalTitle').textContent = 'Add New Project';
    projectForm.reset();
    resetManagerDropdown(); // Clear the manager dropdown selection
    resetClientDropdown();  // Clear the client dropdown selection

    // Default both date fields to today
    const dateInput = document.getElementById('projectDate');
    const startDateInput = document.getElementById('projectStartDate');
    if (dateInput) dateInput.valueAsDate = new Date();
    if (startDateInput) startDateInput.valueAsDate = new Date();

    // Hide the Delete button (not relevant when adding)
    document.getElementById('deleteProjectBtn').classList.add('d-none');

    if (projectModalBS) projectModalBS.show();
}

/**
 * editProject(id)
 * Populates the modal with the selected project's data and opens it in "Edit" mode.
 * Also fetches the manager and client names to display them in the dropdowns.
 *
 * @param {number} id - The project ID to edit
 */
window.editProject = async function (id) {
    resetManagerDropdown();
    resetClientDropdown();

    // Try to find the project in our already-loaded list first
    let project = projects.find(p => p.id === id);
    try {
        // If not found locally (e.g., navigated directly), fetch from API
        if (!project) {
            const response = await fetch(`${PROJECT_GET_BY_ID_API}?id=${id}`, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${getAuthToken()}`,
                    'Content-Type': 'application/json'
                }
            });
            if (response.ok) {
                const data = await response.json();
                project = data.data || data.result;
            }
        }
    } catch (e) { console.error(e); }

    if (!project) return; // Abort if we couldn't find the project

    editingProjectId = id; // Remember which project we're editing for the form submit handler
    document.getElementById('modalTitle').textContent = 'Edit Project';

    // Fill in the basic fields
    document.getElementById('projectName').value = project.name;
    document.getElementById('projectDescription').value = project.description || '';

    // Fill in dates (convert ISO string → YYYY-MM-DD for <input type="date">)
    if (project.startDate) {
        document.getElementById('projectStartDate').value = new Date(project.startDate).toISOString().split('T')[0];
    }
    if (project.dueDate) {
        document.getElementById('projectDate').value = new Date(project.dueDate).toISOString().split('T')[0];
    }

    // ── Manager Dropdown ──
    // Fetch the manager's name from the API so we can display it in the dropdown button
    const managerId = project.managerEmployeeId || project.ManagerEmployeeId;
    if (managerId) {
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
                let employee = data.data || data;
                if (Array.isArray(employee)) employee = employee[0]; // get-by-id should return one record

                if (employee) {
                    selectManager(managerId, `${employee.firstName} ${employee.lastName}`);
                } else {
                    selectManager(managerId, `Manager ID: ${managerId}`); // Fallback
                }
            } else {
                selectManager(managerId, `Manager ID: ${managerId}`);
            }
        } catch (e) {
            selectManager(managerId, `Manager ID: ${managerId}`);
        }
    } else {
        resetManagerDropdown(); // No manager assigned
    }

    // ── Client Dropdown ──
    // Fetch the client's name from DummyJSON so we can display it in the dropdown button
    if (project.clientId) {
        try {
            const response = await fetch(`${CLIENT_API}/${project.clientId}`);
            if (response.ok) {
                const client = await response.json();
                selectClient(project.clientId, `${client.firstName} ${client.lastName}`);
            } else {
                selectClient(project.clientId, `Client ID: ${project.clientId}`); // Fallback
            }
        } catch (e) {
            selectClient(project.clientId, `Client ID: ${project.clientId}`);
        }
    } else {
        resetClientDropdown(); // No client assigned
    }

    if (projectModalBS) projectModalBS.show();

    // Show the Delete button in edit mode and wire it up to this project's ID
    const deleteBtn = document.getElementById('deleteProjectBtn');
    if (deleteBtn) {
        deleteBtn.classList.remove('d-none');
        deleteBtn.onclick = () => confirmDelete(id);
    }
};

// ─────────────────────────────────────────────
// FORM SUBMISSION (Add or Update)
// ─────────────────────────────────────────────

/**
 * handleFormSubmit(e)
 * Called when the project form is submitted.
 * Uses FormData (multipart) instead of JSON because the API may accept file uploads.
 * If editingProjectId is set → updates the project (PUT).
 * Otherwise → creates a new project (POST).
 */
async function handleFormSubmit(e) {
    e.preventDefault(); // Prevent browser page reload

    // Read form values
    const name = document.getElementById('projectName').value;
    const description = document.getElementById('projectDescription').value;
    const startDate = document.getElementById('projectStartDate').value;
    const dueDate = document.getElementById('projectDate').value;
    const managerId = document.getElementById('projectManagerId').value; // Hidden input set by manager-dropdown.js
    const clientId = document.getElementById('projectClientId').value;  // Hidden input set by client-dropdown.js

    // Build FormData (API expects multipart/form-data, not JSON)
    // Note: Do NOT set Content-Type header — the browser sets it automatically with the boundary.
    const formData = new FormData();
    formData.append('Name', name);
    formData.append('Description', description);

    if (startDate) formData.append('StartDate', new Date(startDate).toISOString());
    if (dueDate) formData.append('DueDate', new Date(dueDate).toISOString());

    // Only append IDs if they are valid (non-empty strings)
    // parseInt("") returns NaN, which FormData sends as string "NaN", causing 500 errors
    if (managerId) formData.append('ManagerEmployeeId', parseInt(managerId));
    if (clientId) formData.append('ClientId', parseInt(clientId));

    if (editingProjectId) {
        // ── UPDATE EXISTING PROJECT ──
        formData.append('Id', editingProjectId); // API requires the ID in the body for updates

        try {
            const response = await fetch(`${PROJECT_UPDATE_API}?id=${editingProjectId}`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${getAuthToken()}`
                    // No Content-Type — let browser set it for FormData
                },
                body: formData
            });
            if (response.ok) {
                loadProjects(); // Refresh the list
                if (projectModalBS) projectModalBS.hide();
            } else {
                const errorText = await response.text();
                try {
                    const errorData = JSON.parse(errorText);
                    alert(`Failed to update project (Status ${response.status}): ${JSON.stringify(errorData)}`);
                } catch (e) {
                    alert(`Failed to update project (Status ${response.status}): ${errorText}`);
                }
            }
        } catch (e) {
            console.error(e);
            alert("Error updating project: " + e.message);
        }

    } else {
        // ── CREATE NEW PROJECT ──
        try {
            const response = await fetch(PROJECT_ADD_API, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${getAuthToken()}`
                    // No Content-Type — let browser set it for FormData
                },
                body: formData
            });
            if (response.ok) {
                loadProjects(); // Refresh the list
                if (projectModalBS) projectModalBS.hide();
            } else {
                const errorText = await response.text();
                try {
                    const errorData = JSON.parse(errorText);
                    alert(`Failed to add project (Status ${response.status}): ${JSON.stringify(errorData)}`);
                } catch (e) {
                    alert(`Failed to add project (Status ${response.status}): ${errorText}`);
                }
            }
        } catch (e) {
            console.error(e);
            alert("Error adding project: " + e.message);
        }
    }
}

// ─────────────────────────────────────────────
// DELETE PROJECT
// ─────────────────────────────────────────────

/**
 * confirmDelete(id)
 * Asks for confirmation, then sends a DELETE request to the API.
 * On success, refreshes the project list and closes the modal.
 *
 * @param {number} id - The project ID to delete
 */
window.confirmDelete = async function (id) {
    if (confirm('Are you sure you want to delete this project?')) {
        try {
            const response = await fetch(PROJECT_DELETE_API, {
                method: 'DELETE',
                headers: {
                    'Authorization': `Bearer ${getAuthToken()}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ id: parseInt(id) }) // API expects { id: number }
            });

            if (response.ok) {
                loadProjects(); // Refresh the list
                if (projectModalBS) projectModalBS.hide();
            } else {
                const errorText = await response.text();
                try {
                    const errorData = JSON.parse(errorText);
                    alert(`Failed to delete project (Status ${response.status}): ${JSON.stringify(errorData)}`);
                } catch (e) {
                    alert(`Failed to delete project (Status ${response.status}): ${errorText}`);
                }
            }
        } catch (e) {
            console.error(e);
            alert("Error deleting project: " + e.message);
        }
    }
};

// ─────────────────────────────────────────────
// UTILITY FUNCTIONS
// ─────────────────────────────────────────────

/**
 * getDaysDifference(date1, date2)
 * Returns the number of whole days between two Date objects.
 * Negative result means date2 is in the past (overdue).
 *
 * @param {Date} date1 - Start date (usually today)
 * @param {Date} date2 - End date (usually the due date)
 * @returns {number} Number of days difference
 */
function getDaysDifference(date1, date2) {
    const oneDay = 24 * 60 * 60 * 1000; // Milliseconds in a day
    return Math.round((date2 - date1) / oneDay);
}

/**
 * capitalize(str)
 * Capitalizes the first letter of a string.
 * Used for displaying status labels like "active" → "Active".
 *
 * @param {string} str
 * @returns {string}
 */
function capitalize(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
}

// ─────────────────────────────────────────────
// EVENT LISTENERS
// ─────────────────────────────────────────────

/**
 * setupEventListeners()
 * Attaches all event listeners to DOM elements.
 * Called once during init().
 */
function setupEventListeners() {
    // "New Project" button → open modal in Add mode
    if (addProjectBtn) addProjectBtn.addEventListener('click', openAddProjectModal);

    // Form submission → Add or Update project
    if (projectForm) projectForm.addEventListener('submit', handleFormSubmit);

    // Search box → re-render with filter applied (client-side)
    if (searchInput) searchInput.addEventListener('input', renderProjects);

    // Sort dropdown → re-render with new sort order (client-side)
    if (sortBySelect) sortBySelect.addEventListener('change', renderProjects);
}

// ─────────────────────────────────────────────
// ENTRY POINT
// ─────────────────────────────────────────────

// Wait for the HTML to fully load before running init()
document.addEventListener('DOMContentLoaded', init);
