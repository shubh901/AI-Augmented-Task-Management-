/**
 * dashboard.js
 * Logic for the main dashboard (stats, recent projects, today's tasks).
 */

// Wait for DOM
document.addEventListener('DOMContentLoaded', initDashboard);

async function initDashboard() {
    console.log('Dashboard init...');
    try {
        await Promise.all([
            loadStatsAndDistribution(),
            loadRecentProjects()
        ]);
    } catch (e) {
        console.error('Error loading dashboard data:', e);
    }
}

// ── loadStatsAndDistribution ──
// Fetches tasks to calculate:
// 1. Total Tasks
// 2. In Progress & Completed counts
// 3. Task Distribution (Priority)
// 4. Today's Tasks
async function loadStatsAndDistribution() {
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

        if (!response.ok) throw new Error('Failed to fetch tasks');

        const data = await response.json();
        const tasks = data.data?.records || data.data || data.result || [];

        updateTaskStats(tasks);
        updateTaskDistribution(tasks);
        updateTodayTasks(tasks);

    } catch (e) {
        console.error('Error fetching tasks for dashboard:', e);
        // Set placeholders to 0 on error
        document.getElementById('stat-total-tasks').textContent = '0';
        document.getElementById('stat-in-progress').textContent = '0';
        document.getElementById('stat-completed').textContent = '0';
    }
}

function updateTaskStats(tasks) {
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
}

function updateTaskDistribution(tasks) {
    let high = 0, medium = 0, low = 0;

    tasks.forEach(t => {
        // Normalize priority
        let p = 'medium';
        if (t.priority === 3 || t.priority === 'high' || (t.priority && t.priority.toString().toLowerCase() === 'high')) p = 'high';
        else if (t.priority === 1 || t.priority === 'low' || (t.priority && t.priority.toString().toLowerCase() === 'low')) p = 'low';

        if (p === 'high') high++;
        else if (p === 'low') low++;
        else medium++;
    });

    const total = tasks.length || 1;

    const highPct = Math.round((high / total) * 100);
    const midPct = Math.round((medium / total) * 100);

    // The "low" bar takes the remaining width to ensure 100% total visual width if using stacked
    // OR we can just use the calculated %
    const lowPct = Math.round((low / total) * 100);

    // Update widths
    const barHigh = document.getElementById('dist-bar-high');
    const barMid = document.getElementById('dist-bar-medium');
    const barLow = document.getElementById('dist-bar-low');

    if (barHigh) barHigh.style.width = `${highPct}%`;
    if (barMid) barMid.style.width = `${midPct}%`;
    if (barLow) barLow.style.width = `${100 - highPct - midPct}%`; // Ensure full width

    // Update text counts
    document.getElementById('dist-count-high').textContent = high;
    document.getElementById('dist-count-medium').textContent = medium;
    document.getElementById('dist-count-low').textContent = low;
}

function updateTodayTasks(tasks) {
    const container = document.getElementById('today-tasks-container');
    if (!container) return;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Filter tasks due strictly today
    const todayTasks = tasks.filter(t => {
        if (!t.dueDate && !t.deadline) return false;
        const d = new Date(t.dueDate || t.deadline);
        d.setHours(0, 0, 0, 0);
        return d.getTime() === today.getTime();
    });

    if (todayTasks.length === 0) {
        container.innerHTML = '<div class="text-center py-4 text-muted small">No tasks due today.</div>';
        return;
    }

    container.innerHTML = '';

    todayTasks.forEach(task => {
        // "follow our purple color scheme"
        const el = document.createElement('div');
        // A card-like item
        el.className = 'd-flex align-items-center bg-white p-3 rounded-3 shadow-sm border-start border-4 border-primary mb-2 task-item-hover';

        el.innerHTML = `
            <div class="flex-grow-1">
                <h6 class="mb-1 fw-bold text-dark">${task.title || task.name}</h6>
                <div class="d-flex align-items-center text-muted small">
                    <span class="material-icons-round fs-6 me-1 text-primary">event</span>
                    Today
                </div>
            </div>
            <span class="badge bg-primary-subtle text-primary rounded-pill px-3">
                ${task.status || 'To Do'}
            </span>
        `;
        container.appendChild(el);
    });
}

// ── loadRecentProjects ──
// ── loadRecentProjects ──
async function loadRecentProjects() {
    try {
        const token = getAuthToken();
        const response = await fetch(`${PROJECT_GET_BY_QUERY_API}?skip=0&take=10`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });

        if (!response.ok) return;

        const data = await response.json();
        const projects = data.data?.records || data.data || [];

        // Update Total Projects count
        const totalEl = document.getElementById('stat-total-projects');
        if (totalEl) totalEl.textContent = projects.length;

        const recent = projects.slice(0, 2);
        const container = document.getElementById('recent-projects-container');
        if (!container) return;

        if (recent.length === 0) {
            container.innerHTML = '<div class="col-12 text-center text-muted">No recently active projects.</div>';
            return;
        }

        container.innerHTML = '';

        for (const p of recent) {
            // Fetch Manager Info
            let managerName = 'Unknown';
            let managerInitials = '--';

            const managerId = p.managerEmployeeId || p.ManagerEmployeeId;
            if (managerId) {
                try {
                    const empRes = await fetch(`${EMPLOYEE_GET_BY_ID_API}?EmployeeId=${managerId}`, {
                        method: 'GET',
                        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }
                    });
                    if (empRes.ok) {
                        const empData = await empRes.json();
                        let emp = empData.data || empData;
                        if (Array.isArray(emp)) emp = emp[0];

                        if (emp) {
                            managerName = `${emp.firstName} ${emp.lastName}`;
                            managerInitials = (emp.firstName?.[0] || '') + (emp.lastName?.[0] || '');
                        }
                    }
                } catch (e) { console.error('Error fetching manager', e); }
            }

            const col = document.createElement('div');
            col.className = 'col-md-6';

            // Remove Progress Bar & Comments
            // Add Manager Profile
            // Link to Details

            col.innerHTML = `
                <div class="p-3 border rounded-3 h-100 position-relative bg-white shadow-sm project-card-hover" onclick="location.href='project-details.html?id=${p.id}'">
                    <div class="d-flex justify-content-between align-items-start mb-2">
                         <span class="badge bg-danger-subtle text-danger">High</span>
                         <button class="btn btn-sm btn-link text-muted p-0" onclick="event.stopPropagation()"><span class="material-icons-round">more_horiz</span></button>
                    </div>
                    
                    <h6 class="fw-bold mb-1 text-truncate">${p.title || p.name}</h6>
                    <p class="text-muted small mb-3 text-truncate" style="max-width: 100%;">${p.description || 'No description'}</p>
                    
                    <div class="mt-3 d-flex align-items-center">
                        <div class="d-flex align-items-center gap-2">
                             <div class="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center small" style="width:36px;height:36px;font-size:14px;">
                                ${managerInitials}
                             </div>
                             <div class="d-flex flex-column" style="line-height:1.2;">
                                <span class="text-muted" style="font-size:11px;">Project Manager</span>
                                <span class="small fw-bold text-dark">${managerName}</span>
                             </div>
                        </div>
                    </div>
                </div>
            `;
            container.appendChild(col);
        }

    } catch (e) {
        console.error('Error fetching projects:', e);
        const totalEl = document.getElementById('stat-total-projects');
        if (totalEl) totalEl.textContent = '0';
    }
}
