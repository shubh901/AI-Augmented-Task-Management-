/**
 * app.js
 * Main application logic for the Shardeen Task Manager dashboard.
 * Handles: loading tasks, rendering the task list, adding/editing/deleting tasks,
 * toggling task status, and API-based search.
 *
 * Dependencies:
 *  - api-config.js  : All API endpoint constants (TASK_ADD_API, TASK_GET_BY_QUERY_API, etc.)
 *  - auth.js        : Provides getAuthToken() for Authorization headers
 *  - Bootstrap 5    : Used for the Modal component
 */

// ─────────────────────────────────────────────
// STATE VARIABLES
// These hold data that the whole app needs to share.
// ─────────────────────────────────────────────

let tasks = [];             // Kept for edit-modal lookups; NOT used for Kanban rendering
let editingTaskId = null;   // Stores the ID of the task currently being edited (null = adding new)
let taskModalBS = null;     // Bootstrap Modal instance for the Add/Edit Task modal
let searchDebounceTimer = null; // Timer used to delay the search while user is typing
let draggedTaskId = null;   // ID of the task card currently being dragged

// Cache of employee names: { [employeeId]: "First Last" }
const employeeCache = {};

// Avatar palette — deterministic color per employee ID
const AVATAR_COLORS = ['#7c3aed', '#0ea5e9', '#22c55e', '#f59e0b', '#ec4899', '#6366f1', '#14b8a6', '#f97316'];

/**
 * taskStatusMap  — maps API status string → column key
 *   e.g. { "ToDo": "todo", "Doing": "progress", "Done": "done" }
 *
 * columnStatusIds — maps column key → API status ID
 *   e.g. { todo: 1, progress: 2, done: 3 }
 *
 * Both are populated by loadTaskStatuses() on startup.
 */
let taskStatusMap = {};
let columnStatusIds = { todo: null, progress: null, done: null };

// ── Per-column server-side pagination state ──
let columnCards = { todo: [], progress: [], done: [] }; // cards accumulated per column
let columnSkip = { todo: 0, progress: 0, done: 0 }; // next skip value for API
let columnHasMore = { todo: true, progress: true, done: true }; // set to false once all tasks are loaded

const KANBAN_PAGE_SIZE = -1; // -1 = fetch all tasks at once (no pagination)


// ─────────────────────────────────────────────
// DOM ELEMENT REFERENCES
// Grabbed once at startup so we don't query the DOM repeatedly.
// ─────────────────────────────────────────────

const taskForm = document.getElementById('taskForm');          // The Add/Edit task form
const searchInput = document.getElementById('searchInput');       // Search box in the header
const filterPriority = document.getElementById('filterPriority');    // Priority dropdown filter


// ─────────────────────────────────────────────
// INITIALIZATION
// ─────────────────────────────────────────────

/**
 * init()
 * Called when the page finishes loading (DOMContentLoaded).
 * Sets up the Bootstrap modal, loads tasks from the API, and attaches event listeners.
 */
function init() {
    const modalEl = document.getElementById('taskModal');
    if (modalEl) taskModalBS = new bootstrap.Modal(modalEl);

    initAssigneeDropdown();

    // Load status definitions first (captures IDs for per-column API calls),
    // then start the Kanban board.
    loadTaskStatuses().then(() => initKanban());

    // Load task statistics
    loadTaskStats();

    setupEventListeners();
}


// ─────────────────────────────────────────────
// TASK STATUS LOADING
// ─────────────────────────────────────────────

/**
 * loadTaskStatuses()
 * Fetches the list of task statuses from the API and builds taskStatusMap.
 *
 * API returns: [ { id:1, status:"ToDo" }, { id:2, status:"Doing" }, { id:3, status:"Done" } ]
 *
 * We map each status string to a column key by sort order:
 *   id 1 ("ToDo")  → 'todo'
 *   id 2 ("Doing") → 'progress'
 *   id 3 ("Done")  → 'done'
 *
 * Falls back to a hardcoded map if the API call fails.
 */
async function loadTaskStatuses() {
    try {
        const response = await fetch(`${TASK_STATUS_GET_BY_QUERY_API}?skip=0&take=-1`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            }
        });

        if (response.ok) {
            const data = await response.json();
            const records = data.data?.records || data.data || data.result || [];
            const sorted = [...records].sort((a, b) => a.id - b.id);
            const colKeys = ['todo', 'progress', 'done'];

            sorted.forEach((s, i) => {
                if (i < colKeys.length) {
                    taskStatusMap[s.status] = colKeys[i]; // "ToDo" → "todo"
                    columnStatusIds[colKeys[i]] = s.id;       // "todo" → 1
                }
            });

            console.log('[Task Statuses]', taskStatusMap, columnStatusIds);
        } else {
            console.warn('Task status API failed — using fallback.');
            useFallbackStatusMap();
        }
    } catch (e) {
        console.warn('Could not fetch task statuses, using fallback.', e);
        useFallbackStatusMap();
    }
}

/**
 * useFallbackStatusMap()
 * Hardcoded fallback in case the status API is unavailable.
 */
function useFallbackStatusMap() {
    taskStatusMap = { 'ToDo': 'todo', 'Doing': 'progress', 'Done': 'done' };
    columnStatusIds = { todo: 1, progress: 2, done: 3 };
}


// ─────────────────────────────────────────────
// KANBAN INIT & SERVER-SIDE PAGINATION
// ─────────────────────────────────────────────

/**
 * initKanban()
 * Resets all three columns and kicks off parallel first-page API calls.
 * Called on startup, after drag-drop, and when search/filter changes.
 */
function initKanban() {
    // Clear the local task cache so handleDrop always reads status from fresh API data
    tasks.length = 0;

    // Reset per-column pagination state
    ['todo', 'progress', 'done'].forEach(s => {
        columnCards[s] = [];
        columnSkip[s] = 0;
        columnHasMore[s] = true;
    });

    // Render empty shells immediately (shows column headers + empty state)
    renderKanban();

    // Kick off the first API call for each column in parallel
    ['todo', 'progress', 'done'].forEach(s => loadColumnData(s));
}

/**
 * loadColumnData(status)
 * Fetches the next KANBAN_PAGE_SIZE tasks for the given column from the API.
 * Appends results to columnCards[status] and re-renders that column.
 *
 * @param {string} status - 'todo' | 'progress' | 'done'
 */
async function loadColumnData(status) {
    if (!columnHasMore[status]) return;

    const statusId = columnStatusIds[status];
    const searchText = searchInput?.value.trim() || '';
    const priority = filterPriority?.value || 'all';

    // Build URL: filter by status ID + optional title search
    let url = `${TASK_GET_BY_QUERY_API}?skip=${columnSkip[status]}&take=${KANBAN_PAGE_SIZE}`;
    if (statusId) url += `&taskStatusId=${statusId}`;
    if (searchText) url += `&title=${encodeURIComponent(searchText)}`;

    try {
        const response = await fetch(url, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            }
        });

        if (!response.ok) {
            console.error(`Failed to load ${status} tasks`, response.status);
            return;
        }

        const data = await response.json();
        let records = [];
        if (Array.isArray(data)) records = data;
        else if (data.data?.records) records = data.data.records;
        else if (Array.isArray(data.data)) records = data.data;
        else if (Array.isArray(data.result)) records = data.result;

        // Keep a local copy for the edit-modal lookup (tasks[])
        tasks.push(...records);

        // Client-side priority filter (API may not support priority as a query param)
        const priorityFiltered = records.filter(task => {
            const p = getTaskPriority(task);
            return priority === 'all' || p === priority;
        });

        // Always filter by status client-side.
        // The API's taskStatusId param may be ignored — this guarantees correctness.
        const forThisColumn = priorityFiltered.filter(t => getTaskStatus(t) === status);

        columnCards[status].push(...forThisColumn);
        columnSkip[status] += records.length;                  // advance skip by raw count
        columnHasMore[status] = KANBAN_PAGE_SIZE > 0 && records.length === KANBAN_PAGE_SIZE;

        // Append the new cards to the column (without clearing existing ones)
        _appendCards(status, forThisColumn);

    } catch (e) {
        console.error(`Error loading ${status} tasks:`, e);
    }
}

/**
 * loadTasks() — compatibility shim.
 * Some existing code (drag-drop, delete) still calls loadTasks().
 * Redirect to initKanban() so the board refreshes correctly.
 */
function loadTasks() { initKanban(); }



// ─────────────────────────────────────────────
// KANBAN RENDER
// ─────────────────────────────────────────────

/**
 * getTaskStatus(task)
 * Maps a task's status string to its Kanban column key using the
 * taskStatusMap fetched from the API.
 *
 * Falls back to fuzzy matching only if the map hasn't been loaded yet.
 */
function getTaskStatus(task) {
    const status = task.status || '';

    // Exact match from API-loaded map (e.g. "ToDo" → 'todo')
    if (taskStatusMap[status]) return taskStatusMap[status];

    // Fallback fuzzy match (safety net while map is loading)
    const s = status.toLowerCase();
    if (s.includes('progress') || s.includes('doing')) return 'progress';
    if (s.includes('done') || s.includes('complete')) return 'done';
    return 'todo';
}

/**
 * getTaskPriority(task)
 * Normalizes a task's priority to 'low', 'medium', or 'high'.
 */
function getTaskPriority(task) {
    if (task.priority === 1 || task.priority === 'low') return 'low';
    if (task.priority === 3 || task.priority === 'high') return 'high';
    return 'medium';
}

/**
 * avatarColor(id)
 * Returns a deterministic background color for an employee avatar.
 */
function avatarColor(id) {
    const n = parseInt(id, 10) || 0;
    return AVATAR_COLORS[n % AVATAR_COLORS.length];
}

/**
 * buildTaskCard(task)
 * Builds and returns a Kanban card DOM element for the given task.
 * Cards are draggable and show: priority badge, title, assignee avatar, due date.
 * Edit/Delete buttons appear on hover.
 */
function buildTaskCard(task) {
    const title = task.title || task.name || 'Untitled';
    const priority = getTaskPriority(task);
    const priorityLabel = priority === 'low' ? 'LOW' : priority === 'high' ? 'HIGH' : 'MEDIUM';
    const dueDate = task.dueDate || task.deadline || '';

    // Assignee display
    const empId = task.assignToEmployeeId;
    const empName = (empId && employeeCache[empId]) ? employeeCache[empId] : null;
    // Show #ID in the avatar circle (like the reference image)
    const avatarLabel = empId ? `#${empId}` : '?';
    const avatarBg = empId ? avatarColor(empId) : '#adb5bd';
    // Tooltip shows full name if cached
    const avatarTitle = empName || (empId ? `Employee #${empId}` : 'Unassigned');

    const card = document.createElement('div');
    card.className = 'kanban-card';
    card.setAttribute('draggable', 'true');
    card.dataset.taskId = task.id;

    card.innerHTML = `
        <div class="kanban-card-actions">
            <button class="edit-btn" onclick="editTask('${task.id}')" title="Edit">
                <span class="material-icons-round">edit</span>
            </button>
            <button class="delete-btn" onclick="deleteTask('${task.id}')" title="Delete">
                <span class="material-icons-round">delete</span>
            </button>
        </div>
        <div class="priority-badge priority-${priority}">${priorityLabel}</div>
        <p class="kanban-card-title">${title}</p>
        <div class="kanban-card-footer">
            <div class="kanban-avatar" style="background:${avatarBg}" title="${avatarTitle}">${avatarLabel}</div>
            ${dueDate
            ? (() => {
                const d = new Date(dueDate);
                // Check if overdue: strictly before today (ignoring time)
                const now = new Date();
                now.setHours(0, 0, 0, 0);
                const isOverdue = d < now && task.status !== 'Done' && task.status !== 'Completed';

                return `<span class="kanban-date ${isOverdue ? 'text-danger fw-bold' : ''}" title="${isOverdue ? 'Overdue!' : ''}">
                       <span class="material-icons-round" style="font-size:1rem">${isOverdue ? 'event_busy' : 'calendar_today'}</span>
                       ${formatDate(dueDate)}
                   </span>`;
            })()
            : '<span class="kanban-date text-muted">No date</span>'
        }
        </div>
    `;

    // Drag events
    card.addEventListener('dragstart', () => {
        draggedTaskId = task.id;
        setTimeout(() => card.classList.add('dragging'), 0);
    });
    card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        draggedTaskId = null;
    });

    return card;
}

// ─────────────────────────────────────────────
// PER-COLUMN OBSERVER STATE
// ─────────────────────────────────────────────

// One IntersectionObserver per column — disconnected on each initKanban() reset
let columnObservers = { todo: null, progress: null, done: null };


/**
 * renderKanban()
 * Clears all three columns and shows empty-state shells.
 * Called by initKanban() before the first API results arrive.
 * Also called by search/priority filter (initKanban calls it then fires loadColumnData).
 */
function renderKanban() {
    // Disconnect all existing observers (board is being fully reset)
    ['todo', 'progress', 'done'].forEach(status => {
        if (columnObservers[status]) {
            columnObservers[status].disconnect();
            columnObservers[status] = null;
        }
        const cardsEl = document.getElementById(`cards-${status}`);
        const emptyEl = document.getElementById(`empty-${status}`);
        const countEl = document.getElementById(`count-${status}`);
        if (cardsEl) cardsEl.innerHTML = '';
        if (emptyEl) emptyEl.classList.remove('d-none'); // show empty state while loading
        if (countEl) countEl.textContent = '…';
    });
}


/**
 * _appendCards(status, newTasks)
 * Appends a batch of task cards to the given column.
 * Hides the empty state, updates the count badge, and attaches a sentinel
 * if there might be more tasks (i.e., we got a full page from the API).
 *
 * @param {string} status   - 'todo' | 'progress' | 'done'
 * @param {Array}  newTasks - Tasks returned by the latest loadColumnData() call
 */
function _appendCards(status, newTasks) {
    const cardsEl = document.getElementById(`cards-${status}`);
    const emptyEl = document.getElementById(`empty-${status}`);
    const countEl = document.getElementById(`count-${status}`);
    if (!cardsEl) return;

    // Remove any existing sentinel before appending new cards
    cardsEl.querySelector('.kanban-sentinel')?.remove();

    if (newTasks.length > 0) {
        if (emptyEl) emptyEl.classList.add('d-none');
        const frag = document.createDocumentFragment();
        newTasks.forEach((task, index) => {
            const card = buildTaskCard(task);
            // Staggered animation delay: 50ms per card
            card.style.animationDelay = `${index * 0.1}s`;
            frag.appendChild(card);
        });
        cardsEl.appendChild(frag);
    }

    // Update count badge with total accumulated
    if (countEl) countEl.textContent = columnCards[status].length;

    // If there might be more pages, re-attach the sentinel
    if (columnHasMore[status]) {
        _attachSentinel(status, cardsEl);
    } else {
        // All tasks loaded — show accurate total and ensure empty state if 0
        if (columnCards[status].length === 0 && emptyEl) {
            emptyEl.classList.remove('d-none');
        }
    }
}


/**
 * _attachSentinel(status, cardsEl)
 * Appends a spinning sentinel at the bottom of the column scroll area.
 * When it enters view, calls loadColumnData() to fetch the next page.
 *
 * @param {string}      status  - column key
 * @param {HTMLElement} cardsEl - the scrollable cards container
 */
function _attachSentinel(status, cardsEl) {
    if (!columnHasMore[status]) return;

    const sentinel = document.createElement('div');
    sentinel.className = 'kanban-sentinel';
    sentinel.innerHTML = '<span class="material-icons-round" style="font-size:1rem;opacity:.4;animation:spin 1s linear infinite">autorenew</span>';
    cardsEl.appendChild(sentinel);

    const observer = new IntersectionObserver(entries => {
        if (!entries[0].isIntersecting) return;
        // Sentinel scrolled into view — fetch next page
        observer.disconnect();
        columnObservers[status] = null;
        loadColumnData(status);
    }, {
        root: cardsEl,
        threshold: 0.1
    });

    // Wait for the browser to finish laying out the cards, then decide:
    //  • If the column overflows (is scrollable) → attach the observer.
    //    The sentinel will fire only when the user scrolls to the bottom.
    //  • If the column still fits in view → don't observe (it would fire immediately).
    //    Instead, silently load the next batch right away.
    setTimeout(() => {
        if (!columnHasMore[status]) {
            sentinel.remove(); // no more data — clean up
            return;
        }

        if (cardsEl.scrollHeight > cardsEl.clientHeight) {
            // Column is scrollable → user-driven infinite scroll
            observer.observe(sentinel);
            columnObservers[status] = observer;
        } else {
            // Column fits in view → auto-load next batch without user scroll
            sentinel.remove();
            loadColumnData(status); // will call _appendCards → _attachSentinel again
        }
    }, 100);
}



// ─────────────────────────────────────────────
// EMPLOYEE NAME CACHE HELPER
// ─────────────────────────────────────────────

/**
 * fetchEmployeeName(id)
 * Fetches an employee's full name from the API and stores it in `employeeCache`.
 * Once fetched, re-renders the task list so the name appears instead of the ID.
 * Uses the cache to avoid duplicate API calls for the same employee.
 *
 * @param {number|string} id - The employee's ID.
 */
async function fetchEmployeeName(id) {
    if (employeeCache[id] !== undefined) return;
    employeeCache[id] = null; // mark as fetching

    try {
        const response = await fetch(`${EMPLOYEE_GET_BY_ID_API}?EmployeeId=${id}`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            }
        });

        if (response.ok) {
            const data = await response.json();
            const emp = data.data || data;
            employeeCache[id] = emp.firstName
                ? `${emp.firstName} ${emp.lastName}`
                : `Employee #${id}`;
        } else {
            console.warn(`Failed to fetch employee ${id}`);
            employeeCache[id] = `Employee #${id}`;
        }
    } catch (e) {
        console.error('Error fetching employee name:', e);
        employeeCache[id] = `Employee #${id}`;
    }
}


// ─────────────────────────────────────────────
// DRAG AND DROP — column drop handler
// ─────────────────────────────────────────────

/**
 * handleDrop(event, targetStatus)
 * Called when a task card is dropped onto a Kanban column.
 * Calls the appropriate status-update API and re-renders the board.
 *
 * @param {DragEvent} event        - The drop event
 * @param {string}    targetStatus - 'todo' | 'progress' | 'done'
 */
window.handleDrop = async function (event, targetStatus) {
    event.preventDefault();
    document.querySelectorAll('.kanban-column').forEach(c => c.classList.remove('drag-over'));

    if (!draggedTaskId) return;

    // Find the task and check if status actually changed
    const task = tasks.find(t => t.id == draggedTaskId);
    if (!task) return;
    if (getTaskStatus(task) === targetStatus) return; // No-op — same column

    // If reverting from Done → requires a reason
    const isCurrentlyDone = getTaskStatus(task) === 'done';
    let reason = null;
    if (isCurrentlyDone) {
        reason = prompt('Please provide a reason for reverting this task:');
        if (reason === null) return;       // User pressed Cancel
        if (!reason.trim()) { alert('A reason is required.'); return; }
    }

    // Map targetStatus → API URL
    const statusUrlMap = {
        todo: TASK_STATUS_TODO_API,
        progress: TASK_STATUS_DOING_API,
        done: TASK_STATUS_DONE_API
    };
    const url = statusUrlMap[targetStatus];
    if (!url) return;

    const body = { taskId: draggedTaskId };
    if (reason) body.reason = reason;

    try {
        const response = await fetch(url, {
            method: 'PUT',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(body)
        });

        if (response.ok) {
            loadTasks(); // Refresh board
        } else {
            const text = await response.text();
            try { alert('Failed: ' + JSON.parse(text).message); } catch (_) { alert('Failed: ' + text); }
            loadTasks();
        }
    } catch (e) {
        console.error(e);
        alert('Error updating task status.');
        loadTasks();
    }
};


// ─────────────────────────────────────────────
// ADD / EDIT TASK MODAL
// ─────────────────────────────────────────────

/**
 * openAddTaskModal(defaultStatus)
 * Resets the form and opens the modal in "Add New Task" mode.
 * @param {string} defaultStatus - Optional: 'todo' | 'progress' | 'done'
 *                                  Pre-selects the status when opened from a column + button.
 */
function openAddTaskModal(defaultStatus) {
    editingTaskId = null;
    document.getElementById('modalTitle').textContent = 'Add New Task';
    taskForm.reset();

    // Default the due date to today
    const dateInput = document.getElementById('taskDate');
    if (dateInput) dateInput.valueAsDate = new Date();

    // Pre-select status if opened from a specific column's + button
    const statusSelect = document.getElementById('taskStatus');
    if (statusSelect) {
        if (defaultStatus === 'progress') statusSelect.value = 'progress';
        else if (defaultStatus === 'done') statusSelect.value = 'done';
        else statusSelect.value = 'todo';
    }

    // Reset the assignee dropdown: clear selection and reload first page of employees
    resetAssigneeDropdown();

    if (taskModalBS) taskModalBS.show();
}

/**
 * editTask(id)
 * Populates the modal form with the selected task's data and opens it in "Edit" mode.
 * Refreshes the employee dropdown first, then selects the assigned employee.
 * If the assigned employee isn't in the dropdown (due to pagination), it fetches and adds them.
 *
 * @param {string|number} id - The task ID to edit.
 */
window.editTask = async function (id) {
    // Find the task in our local array. Use loose equality (==) because
    // the ID from the HTML attribute is a string, but the task object may have a number.
    const task = tasks.find(t => t.id == id);
    if (!task) return;

    editingTaskId = id; // Remember which task we're editing for the form submit handler
    document.getElementById('modalTitle').textContent = 'Edit Task';
    taskForm.reset();

    // Fill in the task name
    document.getElementById('taskName').value = task.title || task.name;

    // ── Assignee dropdown ──
    // Reset the dropdown first (clears any previous selection and reloads page 1).
    resetAssigneeDropdown();

    if (task.assignToEmployeeId) {
        // Resolve the employee name from cache, or fetch it from the API
        let empName = employeeCache[task.assignToEmployeeId];

        if (!empName) {
            try {
                const response = await fetch(`${EMPLOYEE_GET_BY_ID_API}?id=${task.assignToEmployeeId}`, {
                    method: 'GET',
                    headers: { 'Authorization': `Bearer ${getAuthToken()}`, 'Content-Type': 'application/json' }
                });
                if (response.ok) {
                    const data = await response.json();
                    const emp = data.data || data;
                    empName = emp.firstName ? `${emp.firstName} ${emp.lastName}` : `Employee #${task.assignToEmployeeId}`;
                    employeeCache[task.assignToEmployeeId] = empName; // Store in cache
                }
            } catch (e) {
                console.error("Failed to fetch assigned employee name", e);
            }
        }

        // Pre-fill the dropdown button label and hidden input with the assigned employee
        selectAssignee(task.assignToEmployeeId, empName || `Employee #${task.assignToEmployeeId}`);
    }

    // ── Due Date ──
    if (task.dueDate || task.deadline) {
        const d = new Date(task.dueDate || task.deadline);
        const iso = d.toISOString().split('T')[0]; // Format as YYYY-MM-DD for <input type="date">
        document.getElementById('taskDate').value = iso;
    }

    // ── Priority ──
    // API stores priority as an integer: 1=Low, 2=Medium, 3=High
    let pVal = 'medium';
    if (task.priority === 1 || task.priority === 'low') pVal = 'low';
    else if (task.priority === 3 || task.priority === 'high') pVal = 'high';
    document.getElementById('taskPriority').value = pVal;

    // ── Status ──
    // API returns status as a string like "ToDo", "Doing", "Done"
    let sVal = 'todo';
    const s = (task.status || '').toLowerCase();
    if (s.includes('progress') || s.includes('doing')) sVal = 'progress';
    else if (s.includes('done') || s.includes('complete')) sVal = 'done';
    document.getElementById('taskStatus').value = sVal;

    if (taskModalBS) taskModalBS.show();
};


// (Employee dropdown state and loading functions removed.)
// The assignee dropdown is now handled by assigneeDropdownInstance
// in searchable-dropdown.js, which provides infinite scroll + search.
// Use: initAssigneeDropdown(), resetAssigneeDropdown(), selectAssignee(id, name)


// ─────────────────────────────────────────────
// FORM SUBMISSION (Add or Update Task)
// ─────────────────────────────────────────────

/**
 * handleFormSubmit(e)
 * Called when the task form is submitted.
 * If editingTaskId is set → updates the existing task.
 * Otherwise → creates a new task.
 * Status changes are handled via separate dedicated API endpoints.
 */
async function handleFormSubmit(e) {
    e.preventDefault();

    // Read values from the form fields
    const taskName = document.getElementById('taskName').value;
    const employeeId = document.getElementById('taskAssigneeId').value;
    const dueDate = document.getElementById('taskDate').value;
    const priority = document.getElementById('taskPriority').value;
    const status = document.getElementById('taskStatus').value;

    const priorityMap = { 'low': 1, 'medium': 2, 'high': 3 };

    const payload = {
        title: taskName,
        assignToEmployeeId: parseInt(employeeId) || null,
        dueDate: dueDate ? new Date(dueDate).toISOString() : null,
        priority: priorityMap[priority] || 2,
    };

    try {
        if (editingTaskId) {
            // ── UPDATE EXISTING TASK ──
            payload.id = editingTaskId;

            // Step 1: Update details
            const response = await fetch(TASK_UPDATE_API, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getAuthToken() },
                body: JSON.stringify(payload)
            });

            if (!response.ok) throw new Error(await response.text());

            // Step 2: Update status if changed
            const currentTask = tasks.find(t => t.id == editingTaskId);
            const currentStatus = (currentTask?.status || '').toLowerCase();
            const newStatus = status;

            let statusUrl = null;
            if (status === 'todo') statusUrl = TASK_STATUS_TODO_API;
            else if (status === 'progress') statusUrl = TASK_STATUS_DOING_API;
            else if (status === 'done') statusUrl = TASK_STATUS_DONE_API;

            if (statusUrl && currentStatus !== newStatus) {
                // Check for revert reason
                const isCurrentlyDone = currentStatus.includes('done') || currentStatus.includes('complete');
                const isNewStatusDone = newStatus === 'done';

                const body = { taskId: editingTaskId };

                if (isCurrentlyDone && !isNewStatusDone) {
                    const reason = prompt("Please provide a reason for reverting this task:");
                    if (reason === null) return;
                    if (!reason.trim()) { alert("Reason required."); return; }
                    body.reason = reason;
                }

                const statusRes = await fetch(statusUrl, {
                    method: 'PUT',
                    headers: { 'Authorization': 'Bearer ' + getAuthToken(), 'Content-Type': 'application/json' },
                    body: JSON.stringify(body)
                });

                if (!statusRes.ok) {
                    alert("Task details updated, but status update failed: " + await statusRes.text());
                } else {
                    alert("Task updated successfully!");
                }
            } else {
                alert("Task updated successfully!");
            }

        } else {
            // ── CREATE NEW TASK ──
            const response = await fetch(TASK_ADD_API, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getAuthToken() },
                body: JSON.stringify(payload)
            });

            if (!response.ok) throw new Error(await response.text());

            const data = await response.json();
            const newTaskId = data.data?.id || data.result?.id || data.id;

            // Update status if needed
            if (newTaskId && status !== 'todo') {
                let statusUrl = null;
                if (status === 'progress') statusUrl = TASK_STATUS_DOING_API;
                else if (status === 'done') statusUrl = TASK_STATUS_DONE_API;

                if (statusUrl) {
                    await fetch(statusUrl, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getAuthToken() },
                        body: JSON.stringify({ taskId: newTaskId })
                    });
                }
            }
            alert("Task created successfully!");
        }

        if (taskModalBS) taskModalBS.hide();
        loadTasks(); // Refresh board

        // Refresh stats if function exists
        if (typeof loadTaskStats === 'function') loadTaskStats();

    } catch (e) {
        console.error(e);
        alert("Error: " + e.message);
    }
}


// ─────────────────────────────────────────────
// TASK STATS (for Tasks Page)
// ─────────────────────────────────────────────

/**
 * loadTaskStats()
 * Fetches all tasks (limit 1000) to calculate:
 * 1. Total Tasks
 * 2. In Progress
 * 3. Completed
 * Updates the summary cards on tasks.html.
 */
async function loadTaskStats() {
    // Only run if the stats elements exist (i.e. we are on tasks.html)
    const elTotal = document.getElementById('stat-total-tasks');
    if (!elTotal) return;

    try {
        const token = getAuthToken();
        if (!token) return;

        // Fetch all tasks (using a large limit)
        const response = await fetch(`${TASK_GET_BY_QUERY_API}?skip=0&take=1000`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });

        if (!response.ok) throw new Error('Failed to fetch tasks for stats');

        const data = await response.json();
        const tasks = data.data?.records || data.data || data.result || [];

        const total = tasks.length;

        // Count specific statuses
        const inProgress = tasks.filter(t => {
            const s = (t.status || '').toLowerCase();
            return s.includes('progress') || s.includes('doing');
        }).length;

        const completed = tasks.filter(t => {
            const s = (t.status || '').toLowerCase();
            return s.includes('done') || s.includes('complete');
        }).length;

        document.getElementById('stat-total-tasks').textContent = total;
        document.getElementById('stat-in-progress').textContent = inProgress;
        document.getElementById('stat-completed').textContent = completed;

    } catch (e) {
        console.error('Error loading task stats:', e);
        if (elTotal) elTotal.textContent = '-';
        const elProg = document.getElementById('stat-in-progress');
        if (elProg) elProg.textContent = '-';
        const elDone = document.getElementById('stat-completed');
        if (elDone) elDone.textContent = '-';
    }
}


// ─────────────────────────────────────────────
// DELETE TASK
// ─────────────────────────────────────────────

/**
 * deleteTask(id)
 * Asks for confirmation, then calls the delete API.
 * On success, refreshes the task list.
 *
 * @param {string|number} id - The ID of the task to delete.
 */
window.deleteTask = async function (id) {
    // Client-side check: API only allows deleting 'To Do' tasks
    const task = tasks.find(t => t.id == id);
    if (task) {
        const status = (task.status || '').toLowerCase();
        // If status is 'progress', 'doing', 'done', 'complete' — deny delete
        if (status.includes('progress') || status.includes('doing') || status.includes('complete')) {
            alert("Only 'To Do' tasks can be deleted.");
            return;
        }
    }

    if (!confirm('Are you sure you want to delete this task?')) return;

    try {
        const response = await fetch(TASK_DELETE_API, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ id: id }) // API expects { id: ... }
        });

        if (response.ok) {
            loadTasks(); // Refresh the list after deletion
        } else {
            const text = await response.text();
            alert("Failed to delete task: " + text);
        }
    } catch (e) {
        console.error(e);
        alert("Error deleting task.");
    }
};


// ─────────────────────────────────────────────
// TOGGLE TASK STATUS (Checkbox)
// ─────────────────────────────────────────────

/**
 * toggleTaskStatus(id, currentStatusLabel)
 * Called when the checkbox next to a task is clicked.
 * If the task is currently "Done" → moves it back to "To Do" (requires a reason).
 * If the task is not "Done" → marks it as "Done".
 *
 * @param {string|number} id                - The task ID.
 * @param {string}        currentStatusLabel - The current status label ("To Do", "In Progress", "Done").
 */
window.toggleTaskStatus = async function (id, currentStatusLabel) {
    const isDone = currentStatusLabel === 'Done';
    let reason = null;

    // If reverting from Done, the API requires a reason
    if (isDone) {
        reason = prompt("Please provide a reason for reverting this task:");
        if (reason === null) return; // User pressed Cancel — abort
        if (!reason.trim()) {
            alert("A reason is required to revert a completed task.");
            return;
        }
    }

    // Choose the correct status endpoint based on current state
    const url = isDone ? TASK_STATUS_TODO_API : TASK_STATUS_DONE_API;

    // Build the payload; include reason only when reverting from Done
    const payload = { taskId: id };
    if (reason) payload.reason = reason;

    try {
        const response = await fetch(url, {
            method: 'PUT',
            headers: {
                'Authorization': `Bearer ${getAuthToken()}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        if (response.ok) {
            loadTasks(); // Refresh to show updated status
        } else {
            // Try to parse the error message from the API response
            const text = await response.text();
            try {
                const json = JSON.parse(text);
                alert("Failed to update status: " + (json.message || text));
            } catch (_) {
                alert("Failed to update status: " + text);
            }
            loadTasks(); // Revert the checkbox visually by reloading
        }
    } catch (e) {
        console.error(e);
        alert("Error updating status.");
        loadTasks();
    }
};


// ─────────────────────────────────────────────
// UTILITY FUNCTIONS
// ─────────────────────────────────────────────

/**
 * formatDate(dateString)
 * Converts an ISO date string into a readable format like "Feb 18, 2026".
 * Uses UTC to avoid timezone-related date shifting (e.g., showing "Feb 17" instead of "Feb 18").
 *
 * @param {string} dateString - ISO date string from the API.
 * @returns {string} Formatted date string, or '-' if no date provided.
 */
function formatDate(dateString) {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC' // Prevents the date from shifting due to local timezone offset
    });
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
    // Task form submission → handled by handleFormSubmit (Add or Update)
    if (taskForm) taskForm.addEventListener('submit', handleFormSubmit);

    // Search input → reset board and fetch fresh results from API (debounced 400ms)
    if (searchInput) {
        searchInput.addEventListener('input', () => {
            clearTimeout(searchDebounceTimer);
            searchDebounceTimer = setTimeout(() => initKanban(), 400);
        });
    }

    // Priority filter → reset board and reload all columns with the new filter applied
    if (filterPriority) filterPriority.addEventListener('change', () => initKanban());

    // Drag-over column highlight — add/remove .drag-over class
    document.querySelectorAll('.kanban-column').forEach(col => {
        col.addEventListener('dragenter', () => col.classList.add('drag-over'));
        col.addEventListener('dragleave', e => {
            // Only remove if leaving the column itself (not a child element)
            if (!col.contains(e.relatedTarget)) col.classList.remove('drag-over');
        });
    });
}


// ─────────────────────────────────────────────
// ENTRY POINT
// ─────────────────────────────────────────────

// Wait for the HTML to fully load before running init()
document.addEventListener('DOMContentLoaded', init);


// ─────────────────────────────────────────────
// TASK STATS (for Tasks Page)
// ─────────────────────────────────────────────

/**
 * loadTaskStats()
 * Fetches all tasks (limit 1000) to calculate:
 * 1. Total Tasks
 * 2. In Progress
 * 3. Completed
 * Updates the summary cards on tasks.html.
 */
async function loadTaskStats() {
    // Only run if the stats elements exist (i.e. we are on tasks.html)
    const elTotal = document.getElementById('stat-total-tasks');
    if (!elTotal) return;

    try {
        const token = getAuthToken();
        if (!token) return;

        // Fetch all tasks (using a large limit)
        const response = await fetch(`${TASK_GET_BY_QUERY_API}?skip=0&take=1000`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });

        if (!response.ok) throw new Error('Failed to fetch tasks for stats');

        const data = await response.json();
        const tasks = data.data?.records || data.data || data.result || [];

        const total = tasks.length;

        // Count specific statuses
        const inProgress = tasks.filter(t => {
            const s = (t.status || '').toLowerCase();
            return s.includes('progress') || s.includes('doing');
        }).length;

        const completed = tasks.filter(t => {
            const s = (t.status || '').toLowerCase();
            return s.includes('done') || s.includes('complete');
        }).length;

        document.getElementById('stat-total-tasks').textContent = total;
        document.getElementById('stat-in-progress').textContent = inProgress;
        document.getElementById('stat-completed').textContent = completed;

    } catch (e) {
        console.error('Error loading task stats:', e);
        if (elTotal) elTotal.textContent = '-';
        const elProg = document.getElementById('stat-in-progress');
        if (elProg) elProg.textContent = '-';
        const elDone = document.getElementById('stat-completed');
        if (elDone) elDone.textContent = '-';
    }
}
