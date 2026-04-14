/**
 * team.js
 * ─────────────────────────────────────────────
 * Handles all Team Management logic on the Teams page (team.html):
 *  - Loading and displaying project teams from the API
 *  - Creating new teams (POST with FormData)
 *  - Deleting teams (DELETE)
 *  - Viewing team members (in a modal)
 *  - Adding members to a team (POST)
 *  - Removing members from a team (DELETE)
 *  - Loading team roles (paginated, lazy-loaded on dropdown focus)
 *
 * Dependencies:
 *  - api-config.js : All API endpoint constants
 *  - auth.js       : getAuthToken() for Authorization headers
 *  - Bootstrap 5   : Modal components
 */

// ─────────────────────────────────────────────
// STATE VARIABLES
// ─────────────────────────────────────────────

let teams = [];    // Array of team objects loaded from the API
let employees = [];    // Employee list for the "Add Member" dropdown (populated on demand)
let teamDetailsModalBS = null;  // Bootstrap Modal instance for the Team Details modal
let createTeamModalBS = null;  // Bootstrap Modal instance for the Create Team modal
let addMemberToTeamModalBS = null; // Bootstrap Modal instance for the Add Member modal
let currentTeamId = null;  // Tracks which team is currently open in the details modal

// ─────────────────────────────────────────────
// DOM ELEMENT REFERENCES
// ─────────────────────────────────────────────

const teamGrid = document.getElementById('teamGrid');            // Grid where team cards are rendered
const createTeamForm = document.getElementById('createTeamForm');      // Form inside Create Team modal
const addMemberToTeamForm = document.getElementById('addMemberToTeamForm'); // Form inside Add Member modal

// ─────────────────────────────────────────────
// INITIALIZATION
// ─────────────────────────────────────────────

/**
 * Runs when the page finishes loading.
 * Only initializes if the team grid element exists (guards against running on other pages).
 */
document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('teamGrid')) {
        // Initialize Bootstrap Modal instances
        const teamDetailsEl = document.getElementById('teamDetailsModal');
        if (teamDetailsEl) teamDetailsModalBS = new bootstrap.Modal(teamDetailsEl);

        const createTeamEl = document.getElementById('createTeamModal');
        if (createTeamEl) createTeamModalBS = new bootstrap.Modal(createTeamEl);

        const addMemberToTeamEl = document.getElementById('addMemberToTeamModal');
        if (addMemberToTeamEl) addMemberToTeamModalBS = new bootstrap.Modal(addMemberToTeamEl);

        loadTeams();               // Fetch and display all teams
        setupTeamEventListeners(); // Attach button/input listeners
    }
});

// ─────────────────────────────────────────────
// LOAD TEAMS FROM API
// ─────────────────────────────────────────────

/**
 * loadTeams(searchQuery)
 * Fetches all teams from the API (up to 100).
 * Optionally filters by a search query (sent to the API as a query param).
 * Stores results in `teams` and re-renders the grid.
 *
 * @param {string} searchQuery - Optional search text to filter teams by name
 */
async function loadTeams(searchQuery = '') {
    try {
        let url = `${PROJECT_TEAM_GET_BY_QUERY_API}?skip=0&take=100`;
        if (searchQuery) {
            url += `&search=${encodeURIComponent(searchQuery)}`;
        }

        const response = await fetch(url, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            }
        });

        if (response.ok) {
            const data = await response.json();

            // Handle different API response shapes
            let records = [];
            if (Array.isArray(data)) records = data;
            else if (data.data?.records) records = data.data.records;
            else if (data.data && Array.isArray(data.data)) records = data.data;
            else if (data.result && Array.isArray(data.result)) records = data.result;

            teams = records;
            renderTeams(); // Redraw the grid
        } else {
            console.error("Failed to load teams", response.status);
            teamGrid.innerHTML = '<p class="text-center text-danger">Failed to load teams.</p>';
        }
    } catch (e) {
        console.error("Error loading teams:", e);
        teamGrid.innerHTML = '<p class="text-center text-danger">Error loading teams.</p>';
    }
}

// ─────────────────────────────────────────────
// RENDER TEAM CARDS
// ─────────────────────────────────────────────

/**
 * renderTeams()
 * Clears the team grid and renders a card for each team.
 * Also appends a special "Create Team" card at the end.
 * Clicking a team card opens the Team Details modal.
 */
function renderTeams() {
    teamGrid.innerHTML = ''; // Clear existing cards

    teams.forEach(team => {
        const col = document.createElement('div');
        col.className = 'col-md-6 col-lg-3';

        const teamName = team.name || 'Unnamed Team';
        const projectId = team.projectId || '-';
        const memberCount = team.memberCount || 0;

        // Build the avatar: use team image if available, otherwise show the first letter
        let avatarHtml = '';
        if (team.imagePath) {
            avatarHtml = `
                <div class="rounded-circle overflow-hidden mb-3 mx-auto shadow-sm" style="width: 80px; height: 80px;">
                    <img src="${team.imagePath}" alt="${teamName}" class="w-100 h-100 object-fit-cover">
                </div>
            `;
        } else {
            const initial = teamName.charAt(0).toUpperCase();
            avatarHtml = `
                <div class="rounded-circle bg-info text-white d-flex align-items-center justify-content-center mb-3 mx-auto fs-3 fw-bold shadow-sm" style="width: 80px; height: 80px;">
                    <span>${initial}</span>
                </div>
            `;
        }

        // Build the card HTML.
        // Clicking the card opens the Team Details modal.
        // The delete button stops click propagation so it doesn't also open the modal.
        col.innerHTML = `
            <div class="card h-100 border-0 shadow-sm text-center p-3 hover-lift position-relative" style="cursor: pointer;" onclick="openTeamDetails(${team.id}, '${teamName}')">
                <div class="position-absolute top-0 end-0 p-2">
                    <button class="btn btn-sm btn-light text-danger rounded-circle p-1 shadow-sm" onclick="deleteTeam(event, ${team.id})" title="Delete Team">
                        <span class="material-icons-round fs-6">delete</span>
                    </button>
                </div>
                <div class="card-body d-flex flex-column align-items-center">
                    ${avatarHtml}
                    <h5 class="fw-bold mb-1 text-dark">${teamName}</h5>
                    <p class="text-secondary small mb-3">Project ID: ${projectId}</p>
                    
                    <div class="mt-auto">
                        <span class="badge bg-light text-dark border fw-normal">${memberCount} Members</span>
                    </div>
                </div>
            </div>
        `;
        teamGrid.appendChild(col);
    });

    // Always append a "Create Team" placeholder card at the end of the grid
    const addCol = document.createElement('div');
    addCol.className = 'col-md-6 col-lg-3';
    addCol.innerHTML = `
        <div class="card h-100 border border-2 border-dashed bg-transparent d-flex align-items-center justify-content-center p-4 cursor-pointer" onclick="openCreateTeamModal()" style="min-height: 250px; cursor: pointer; border-style: dashed !important; border-color: var(--border-color) !important;">
            <div class="text-center text-secondary">
                <span class="material-icons-round fs-1 mb-2">add_circle_outline</span>
                <p class="fw-medium mb-0">Create Project Team</p>
            </div>
        </div>
    `;
    teamGrid.appendChild(addCol);
}

// ─────────────────────────────────────────────
// TEAM ROLES (for the Add Member dropdown)
// ─────────────────────────────────────────────

// Pagination state for the role dropdown (lazy-loaded when the user opens the dropdown)
let roleSkip = 0;    // How many roles have been loaded so far (for pagination)
const roleTake = 5;    // How many roles to load per request
let isLoadingRoles = false; // Prevents multiple simultaneous role fetches

/**
 * loadProjectTeamRoles(isFirstLoad)
 * Fetches a page of team roles from the API and adds them to the role dropdown.
 * Called lazily when the user focuses/clicks the role dropdown.
 * Supports "Load More" pagination via a special option at the bottom.
 *
 * @param {boolean} isFirstLoad - If true, resets the list before loading
 */
async function loadProjectTeamRoles(isFirstLoad = false) {
    if (isLoadingRoles) return; // Prevent duplicate calls
    isLoadingRoles = true;

    try {
        const select = document.getElementById('newMemberRoleSelect');

        // Reset the skip counter on first load
        if (isFirstLoad) {
            roleSkip = 0;
        }

        const response = await fetch(`${PROJECT_TEAM_ROLE_GET_BY_QUERY_API}?skip=${roleSkip}&take=${roleTake}`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            }
        });

        if (response.ok) {
            const data = await response.json();
            let records = [];
            if (Array.isArray(data)) records = data;
            else if (data.data?.records) records = data.data.records;
            else if (data.data && Array.isArray(data.data)) records = data.data;

            populateRoleSelect(records, isFirstLoad); // Add roles to the dropdown

            // Advance the skip counter for the next page
            if (records.length > 0) {
                roleSkip += records.length;
            }
        } else {
            console.error("Failed to load project team roles");
        }
    } catch (e) {
        console.error("Error loading project team roles:", e);
    } finally {
        isLoadingRoles = false;
    }
}

/**
 * populateRoleSelect(roles, isReset)
 * Adds role options to the role <select> dropdown.
 * If isReset is true, clears existing options first.
 * Appends a "Load more..." option if a full page was returned (indicating more data exists).
 *
 * @param {Array}   roles   - Array of role objects from the API
 * @param {boolean} isReset - Whether to clear existing options before adding new ones
 */
function populateRoleSelect(roles, isReset = false) {
    const select = document.getElementById('newMemberRoleSelect');
    if (!select) return;

    if (isReset) {
        // Clear all options and restore the default placeholder
        select.innerHTML = '<option value="">Select Role...</option>';
    } else {
        // Remove the "Load More" option before appending new ones (it will be re-added if needed)
        const loadMore = select.querySelector('option[value="LOAD_MORE"]');
        if (loadMore) loadMore.remove();
    }

    // Add each role as an <option>
    roles.forEach(role => {
        const option = document.createElement('option');
        option.value = role.role || '';
        option.textContent = role.role || '';
        select.appendChild(option);
    });

    // If a full page was returned, there might be more — show a "Load more..." option
    if (roles.length === roleTake) {
        const loadMoreOption = document.createElement('option');
        loadMoreOption.value = "LOAD_MORE";
        loadMoreOption.textContent = "Load more...";
        loadMoreOption.style.fontWeight = "bold";
        loadMoreOption.style.color = "blue";
        select.appendChild(loadMoreOption);
    }

    // Attach the change handler (using .onchange to avoid duplicate listeners)
    select.onchange = handleRoleChange;
}

/**
 * handleRoleChange(e)
 * Called when the user selects an option in the role dropdown.
 * If "Load More" is selected → loads the next page of roles.
 * Otherwise → loads employees for the selected role (cascading dropdown).
 *
 * @param {Event} e - The change event from the <select>
 */
function handleRoleChange(e) {
    const val = e.target.value;

    if (val === "LOAD_MORE") {
        // User clicked "Load more..." — fetch the next page of roles
        e.preventDefault();
        e.stopPropagation();
        loadProjectTeamRoles(false); // false = append, don't reset
        e.target.value = "";         // Reset selection to placeholder
        return;
    }

    // Normal role selection → load employees for this role
    loadProjectTeamMembersByRole(val);
}

// ─────────────────────────────────────────────
// TEAM MEMBERS (cascading dropdown)
// ─────────────────────────────────────────────

/**
 * loadProjectTeamMembersByRole(roleId)
 * Fetches all employees from the API and populates the "Select Member" dropdown.
 * This is a cascading dropdown — it only activates after a role is selected.
 *
 * @param {string} roleId - The selected role value (used for context, not filtering the API call)
 */
async function loadProjectTeamMembersByRole(roleId) {
    const memberSelect = document.getElementById('newMemberEmployeeId');
    if (!memberSelect) return;

    memberSelect.innerHTML = '<option value="">Loading...</option>';
    memberSelect.disabled = true;

    if (!roleId) {
        memberSelect.innerHTML = '<option value="">Select Role First...</option>';
        return;
    }

    try {
        // Fetch all employees (up to 100) as potential new members
        const url = `${PROJECT_EMPLOYEE_API}?skip=0&take=100`;

        const response = await fetch(url, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            }
        });

        if (response.ok) {
            const data = await response.json();
            let records = [];
            if (Array.isArray(data)) records = data;
            else if (data.data?.records) records = data.data.records;
            else if (data.data && Array.isArray(data.data)) records = data.data;

            populateMemberSelect(records); // Fill the dropdown with employee options
        } else {
            console.error("Failed to load members for role");
            memberSelect.innerHTML = '<option value="">Error loading members</option>';
        }
    } catch (e) {
        console.error("Error loading members by role:", e);
        memberSelect.innerHTML = '<option value="">Error loading members</option>';
    }
}

/**
 * populateMemberSelect(members)
 * Fills the "Select Member" dropdown with employee options.
 * Displays name and job title for each employee.
 *
 * @param {Array} members - Array of employee objects from the API
 */
function populateMemberSelect(members) {
    const select = document.getElementById('newMemberEmployeeId');
    if (!select) return;

    select.innerHTML = '<option value="">Select Member...</option>';
    select.disabled = false;

    members.forEach(member => {
        const option = document.createElement('option');
        option.value = member.id; // Employee ID sent to the API

        // Build display name — handle different property name conventions
        let name = member.memberName || member.employeeName;
        if (!name) {
            const first = member.firstName || member.FirstName || '';
            const last = member.lastName || member.LastName || '';
            name = `${first} ${last}`.trim();
        }
        if (!name) name = `Employee #${member.id}`;

        // Show job title in parentheses if available
        const job = member.jobTitle || member.JobTitle || '';
        option.textContent = job ? `${name} (${job})` : name;

        select.appendChild(option);
    });
}

// ─────────────────────────────────────────────
// CREATE TEAM
// ─────────────────────────────────────────────

/**
 * openCreateTeamModal()
 * Resets the Create Team form and opens the modal.
 */
window.openCreateTeamModal = function () {
    if (createTeamForm) createTeamForm.reset();
    if (createTeamModalBS) createTeamModalBS.show();
}

/**
 * handleCreateTeam(e)
 * Called when the Create Team form is submitted.
 * Sends the team name, project ID, and optional image to the API.
 * On success: hides the modal and refreshes the team grid.
 *
 * @param {Event} e - The form submit event
 */
async function handleCreateTeam(e) {
    e.preventDefault();

    const name = document.getElementById('teamName').value;
    const projectId = document.getElementById('targetProjectId').value;
    const imageFile = document.getElementById('teamImage').files[0]; // Optional image upload

    // Use FormData so we can include the image file
    const formData = new FormData();
    formData.append('Name', name);
    formData.append('ProjectId', projectId);
    if (imageFile) {
        formData.append('ImagePath', imageFile); // Only append if user selected a file
    }

    try {
        const response = await fetch(PROJECT_TEAM_ADD_API, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`
                // No Content-Type — browser sets it automatically for FormData
            },
            body: formData
        });

        if (response.ok) {
            alert('Team created successfully!');
            if (createTeamModalBS) createTeamModalBS.hide();
            loadTeams(); // Refresh the grid
        } else {
            const errorText = await response.text();
            try {
                const err = JSON.parse(errorText);
                alert(`Failed to create team: ${JSON.stringify(err)}`);
            } catch (e) {
                alert(`Failed to create team: ${errorText}`);
            }
        }
    } catch (e) {
        console.error(e);
        alert("Error creating team: " + e.message);
    }
}

// ─────────────────────────────────────────────
// TEAM DETAILS (view members)
// ─────────────────────────────────────────────

/**
 * openTeamDetails(teamId, teamName)
 * Opens the Team Details modal and fetches the list of members for the given team.
 * Shows a loading spinner while fetching, then renders the member list.
 *
 * @param {number} teamId   - The team ID to load members for
 * @param {string} teamName - The team name to display in the modal header
 */
window.openTeamDetails = async function (teamId, teamName) {
    currentTeamId = teamId; // Store so other functions (like Add Member) know which team is open

    // Set modal header
    document.getElementById('teamDetailsName').textContent = teamName || 'Team Details';
    document.getElementById('teamDetailsCount').textContent = 'Loading...';

    // Show loading spinner in the member list area
    document.getElementById('teamMembersList').innerHTML = `
        <div class="text-center py-4 text-secondary">
            <div class="spinner-border spinner-border-sm text-primary mb-2" role="status"></div>
            <p class="mb-0 small">Loading members...</p>
        </div>
    `;

    if (teamDetailsModalBS) teamDetailsModalBS.show();

    // Fetch the team's members from the API
    try {
        const url = `${PROJECT_TEAM_MEMBER_GET_BY_QUERY_API}?projectTeamId=${teamId}&skip=0&take=100`;
        const response = await fetch(url, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            }
        });

        if (response.ok) {
            const data = await response.json();
            // Handle different API response shapes
            let members = [];
            if (Array.isArray(data)) members = data;
            else if (data.data?.records) members = data.data.records;
            else if (data.data && Array.isArray(data.data)) members = data.data;
            else if (data.result && Array.isArray(data.result)) members = data.result;

            renderTeamMembers(members);
        } else {
            document.getElementById('teamMembersList').innerHTML = '<p class="text-danger text-center">Failed to load members.</p>';
        }
    } catch (e) {
        console.error(e);
        document.getElementById('teamMembersList').innerHTML = '<p class="text-danger text-center">Error loading members.</p>';
    }
}

/**
 * renderTeamMembers(members)
 * Renders the list of team members inside the Team Details modal.
 * Each member shows their name, role, and a Remove button.
 *
 * @param {Array} members - Array of team member objects from the API
 */
function renderTeamMembers(members) {
    const list = document.getElementById('teamMembersList');
    document.getElementById('teamDetailsCount').textContent = `${members.length} Members`;
    list.innerHTML = '';

    if (members.length === 0) {
        list.innerHTML = '<p class="text-center text-muted py-3">No members in this team.</p>';
        return;
    }

    members.forEach(member => {
        const item = document.createElement('div');
        item.className = 'list-group-item d-flex align-items-center justify-content-between px-0';

        // Handle different property name conventions from the API
        const name = member.memberEmployeeName || member.name || `Employee #${member.memberEmployeeId}`;
        const role = member.memberRole || member.role || 'Member';

        item.innerHTML = `
            <div class="d-flex align-items-center gap-3">
                <!-- Avatar: first letter of member name -->
                <div class="rounded-circle bg-secondary text-white d-flex align-items-center justify-content-center" style="width: 40px; height: 40px; font-size: 0.9rem;">
                    ${name.charAt(0).toUpperCase()}
                </div>
                <div>
                    <h6 class="mb-0 fw-bold">${name}</h6>
                    <small class="text-muted">${role}</small>
                </div>
            </div>
            <!-- Remove button — passes the member's record ID -->
            <button class="btn btn-sm text-danger" onclick="removeMember(${member.id})">
                <span class="material-icons-round fs-6">delete</span>
            </button>
        `;
        list.appendChild(item);
    });
}

// ─────────────────────────────────────────────
// ADD MEMBER TO TEAM
// ─────────────────────────────────────────────

/**
 * "Add Member" button click handler.
 * Opens the Add Member modal and pre-fills the hidden team ID field.
 */
document.getElementById('addMemberToTeamBtn').addEventListener('click', () => {
    if (!currentTeamId) return; // Safety check — should always be set when modal is open

    // Store the current team ID in the hidden form field
    document.getElementById('targetTeamIdForMember').value = currentTeamId;

    // Reset the employee dropdown
    document.getElementById('newMemberEmployeeId').value = "";

    if (addMemberToTeamModalBS) addMemberToTeamModalBS.show();
});

/**
 * handleAddMemberToTeam(e)
 * Called when the Add Member form is submitted.
 * Sends the team ID, employee ID, and role to the API.
 * On success: hides the modal and refreshes the team details view.
 *
 * @param {Event} e - The form submit event
 */
async function handleAddMemberToTeam(e) {
    e.preventDefault();

    const teamId = document.getElementById('targetTeamIdForMember').value;
    const empId = document.getElementById('newMemberEmployeeId').value;
    const role = document.getElementById('newMemberRoleSelect').value; // Role selected from dropdown

    // Validate inputs
    if (!teamId || !empId) {
        alert("Please select a valid member and ensure the team is loaded.");
        return;
    }

    // Build the API payload
    const payload = {
        projectTeamId: parseInt(teamId),
        memberEmployeeId: parseInt(empId), // API expects "memberEmployeeId" (not "memberId")
        memberRole: `${role}`
    };

    try {
        const response = await fetch(PROJECT_TEAM_MEMBER_ADD_API, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        if (response.ok) {
            alert('Member added to team!');
            if (addMemberToTeamModalBS) addMemberToTeamModalBS.hide();
            // Refresh the team details modal to show the new member
            const name = document.getElementById('teamDetailsName').textContent;
            openTeamDetails(teamId, name);
        } else {
            const errorText = await response.text();
            alert(`Failed to add member: ${errorText}`);
        }
    } catch (e) {
        console.error(e);
        alert('Error adding member: ' + e.message);
    }
}

// ─────────────────────────────────────────────
// DELETE TEAM
// ─────────────────────────────────────────────

/**
 * deleteTeam(e, teamId)
 * Asks for confirmation, then deletes the team via the API.
 * Stops the click event from bubbling up to the card (which would open the details modal).
 *
 * @param {Event}  e      - The click event (used to stop propagation)
 * @param {number} teamId - The team ID to delete
 */
async function deleteTeam(e, teamId) {
    if (e) e.stopPropagation(); // Prevent the card click from also firing

    if (!confirm("Are you sure you want to delete this team? This action cannot be undone.")) return;

    try {
        const response = await fetch(PROJECT_TEAM_DELETE_API, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ id: teamId }) // API expects { id: number }
        });

        if (response.ok) {
            loadTeams(); // Refresh the grid
        } else {
            const errorText = await response.text();
            alert(`Failed to delete team: ${errorText}`);
        }
    } catch (err) {
        console.error(err);
        alert("Error deleting team: " + err.message);
    }
}

// ─────────────────────────────────────────────
// REMOVE MEMBER FROM TEAM
// ─────────────────────────────────────────────

/**
 * removeMember(memberId)
 * Asks for confirmation, then removes a member from the current team.
 * After removal, refreshes the team details modal.
 *
 * @param {number} memberId - The team member record ID (not the employee ID)
 */
async function removeMember(memberId) {
    if (!confirm("Are you sure you want to remove this member?")) return;

    try {
        const payload = {
            id: memberId,
            projectTeamId: currentTeamId // The team we're currently viewing
        };

        const response = await fetch(PROJECT_TEAM_MEMBER_DELETE_API, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        if (response.ok) {
            // Refresh the member list in the details modal
            const name = document.getElementById('teamDetailsName').textContent;
            openTeamDetails(currentTeamId, name);
        } else {
            const text = await response.text();
            alert("Failed to remove: " + text);
        }

    } catch (e) {
        console.error(e);
        alert("Error removing member: " + e.message);
    }
}

// ─────────────────────────────────────────────
// EVENT LISTENERS
// ─────────────────────────────────────────────

/**
 * setupTeamEventListeners()
 * Attaches all event listeners to DOM elements.
 * Called once during initialization.
 */
function setupTeamEventListeners() {
    // Create Team form submission
    if (createTeamForm) createTeamForm.addEventListener('submit', handleCreateTeam);

    // Add Member to Team form submission
    if (addMemberToTeamForm) addMemberToTeamForm.addEventListener('submit', handleAddMemberToTeam);

    // Search box → re-fetch teams from API with search query
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            const query = e.target.value.trim();
            loadTeams(query);
        });
    }

    // Role dropdown — lazy-load roles when the user opens the dropdown
    const roleSelect = document.getElementById('newMemberRoleSelect');
    if (roleSelect) {
        // Load on focus (keyboard navigation)
        roleSelect.addEventListener('focus', () => {
            if (roleSelect.options.length <= 1) { // 1 = only the default "Select Role..." option
                loadProjectTeamRoles(true); // true = reset and load from beginning
            }
        });
        // Also load on click (mouse navigation)
        roleSelect.addEventListener('click', () => {
            if (roleSelect.options.length <= 1) {
                loadProjectTeamRoles(true);
            }
        });
    }
}
