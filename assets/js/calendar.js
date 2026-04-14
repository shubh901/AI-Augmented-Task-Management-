/**
 * calendar.js
 * Handles fetching tasks and rendering the custom week-view calendar and mini-calendar.
 */

// ── DOM ELEMENTS ──
const weekDateRangeText = document.getElementById('weekDateRangeText');
const weekGridContainer = document.getElementById('weekGridContainer');
const prevWeekBtn = document.getElementById('prevWeekBtn');
const nextWeekBtn = document.getElementById('nextWeekBtn');
const todayBtn = document.getElementById('todayBtn');

// Sidebar Elements
const miniMonthYearText = document.getElementById('miniMonthYearText');
const miniCalendarGrid = document.getElementById('miniCalendarGrid');
const miniPrevBtn = document.getElementById('miniPrevBtn');
const miniNextBtn = document.getElementById('miniNextBtn');
const todaysEventsList = document.getElementById('todaysEventsList');
const headerTaskCount = document.getElementById('headerTaskCount');

// ── STATE ──
let currentWeekStart = getStartOfWeek(new Date());
let currentMiniMonth = new Date(currentWeekStart);
currentMiniMonth.setDate(1); // Set to 1st of the month

let allTasks = [];
let employeeCacheLocal = {}; // Basic cache for rendering names in sidebar

// ── CONSTANTS ──
const HOURS_START = 8; // 08 AM
const HOURS_END = 18;  // 06 PM (18:00)
const TASK_COLORS = ['task-color-purple', 'task-color-teal', 'task-color-orange', 'task-color-blue', 'task-color-dark-teal', 'task-color-grey'];


// ── INIT ──
async function initCalendar() {
    await fetchAllTasks(); // Get tasks from API
    renderWeekGrid();
    renderMiniCalendar();
    renderTodaysEvents();
}

// ── API FETCHING ──
async function fetchAllTasks() {
    try {
        const token = getAuthToken();
        if (!token) {
            console.error("[Calendar] No auth token found!");
            return;
        }

        // The API requires fetching by taskStatusId. We will fetch for statuses 1 (ToDo), 2 (Doing), and 3 (Done).
        let allFetched = [];
        for (let i = 1; i <= 3; i++) {
            const response = await fetch(`${TASK_GET_BY_QUERY_API}?skip=0&take=-1&taskStatusId=${i}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (response.ok) {
                const data = await response.json();
                let records = [];
                if (Array.isArray(data)) records = data;
                else if (data.data?.records) records = data.data.records;
                else if (Array.isArray(data.data)) records = data.data;
                else if (Array.isArray(data.result)) records = data.result;

                if (records && records.length > 0) {
                    allFetched.push(...records);
                }
            }
        }

        // Deduplicate tasks by ID to ensure we don't display the exact same task multiple times
        const uniqueTasksMap = new Map();
        allFetched.forEach(t => {
            if (t.id) uniqueTasksMap.set(t.id, t);
        });
        allTasks = Array.from(uniqueTasksMap.values());

        if (headerTaskCount) headerTaskCount.textContent = `${allTasks.length} Tasks`;

        if (allTasks.length > 0) {
            console.log("[Calendar] Fetched Tasks Sample 1:", allTasks[0]);
            console.log("[Calendar] Fetched Tasks Sample 2:", allTasks[allTasks.length - 1]);
        } else {
            console.log("[Calendar] No tasks fetched.");
        }

        if (headerTaskCount) headerTaskCount.textContent = `${allTasks.length} Tasks`;
    } catch (error) {
        console.error("Error fetching tasks for calendar:", error);
    }
}

// ── WEEK GRID RENDER ──
function renderWeekGrid() {
    weekGridContainer.innerHTML = ''; // Clear loading spinner

    // Determine week range text (e.g., "November 2018" or "Oct 28 - Nov 3, 2018")
    const weekEnd = new Date(currentWeekStart);
    weekEnd.setDate(weekEnd.getDate() + 6);

    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

    if (currentWeekStart.getMonth() === weekEnd.getMonth()) {
        weekDateRangeText.textContent = `${monthNames[currentWeekStart.getMonth()]} ${currentWeekStart.getFullYear()}`;
    } else {
        const shortMonths = monthNames.map(m => m.substring(0, 3));
        weekDateRangeText.textContent = `${shortMonths[currentWeekStart.getMonth()]} ${currentWeekStart.getDate()} - ${shortMonths[weekEnd.getMonth()]} ${weekEnd.getDate()}, ${weekEnd.getFullYear()}`;
    }

    // 1. Render Time Axis (Y-Axis)
    const timeAxis = document.createElement('div');
    timeAxis.className = 'time-axis';

    // Blank corner cell
    const cornerCell = document.createElement('div');
    cornerCell.className = 'day-header';
    cornerCell.style.borderBottom = '1px solid var(--border-color)';
    timeAxis.appendChild(cornerCell);

    for (let h = HOURS_START; h <= HOURS_END; h++) {
        const labelRow = document.createElement('div');
        labelRow.className = 'time-slot-label';
        const ampm = h >= 12 ? 'PM' : 'AM';
        const displayH = h % 12 === 0 ? 12 : h % 12;
        labelRow.textContent = `${displayH.toString().padStart(2, '0')} ${ampm}`;
        timeAxis.appendChild(labelRow);
    }
    weekGridContainer.appendChild(timeAxis);

    // 2. Render Day Columns (X-Axis)
    const columnsContainer = document.createElement('div');
    columnsContainer.className = 'day-columns-container';

    const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let i = 0; i < 7; i++) {
        const currentDay = new Date(currentWeekStart);
        currentDay.setDate(currentDay.getDate() + i);
        currentDay.setHours(0, 0, 0, 0);

        const isToday = currentDay.getTime() === today.getTime();

        const dayCol = document.createElement('div');
        dayCol.className = 'day-column';

        // Day Header
        const dayHeader = document.createElement('div');
        dayHeader.className = `day-header ${isToday ? 'today' : ''}`;
        dayHeader.innerHTML = `<span class="date-num">${currentDay.getDate().toString().padStart(2, '0')}</span> <span>${dayNames[i]}</span>`;
        dayCol.appendChild(dayHeader);

        // Hourly Grid Lines
        for (let h = HOURS_START; h <= HOURS_END; h++) {
            const gridLine = document.createElement('div');
            gridLine.className = 'hour-grid-line';
            dayCol.appendChild(gridLine);
        }

        // Render Tasks for this day
        const dayTasks = getTasksForDate(currentDay);
        renderTasksInColumn(dayCol, dayTasks);

        columnsContainer.appendChild(dayCol);
    }

    weekGridContainer.appendChild(columnsContainer);
}

// deterministic block placement since we don't have real times
function renderTasksInColumn(dayCol, tasks) {
    if (!tasks.length) return;

    // First map all tasks to their deterministic time slots
    const taskSlots = tasks.map((task, index) => {
        const hash = task.id ? task.id.toString().split('').reduce((a, b) => a + b.charCodeAt(0), 0) : index;
        const hourOffset = hash % ((HOURS_END - 2) - HOURS_START);
        const startHour = HOURS_START + hourOffset;
        const durationHours = (hash % 3) + 1;
        const colorClass = TASK_COLORS[hash % TASK_COLORS.length];
        return { task, startHour, durationHours, endHour: startHour + durationHours, colorClass };
    });

    // Sort slots by start hour so the cascade works smoothly left-to-right
    taskSlots.sort((a, b) => a.startHour - b.startHour);

    // Calculate overlap cascade levels
    taskSlots.forEach((slot, i) => {
        // Find tasks that start before this one, ending after this one starts
        const overlapsBefore = taskSlots.slice(0, i).filter(prevSlot =>
            Math.max(slot.startHour, prevSlot.startHour) < Math.min(slot.endHour, prevSlot.endHour)
        );
        slot.cascadeLevel = overlapsBefore.length;
    });

    taskSlots.forEach(slot => {
        const { task, startHour, durationHours, endHour, colorClass, cascadeLevel } = slot;

        // Pick top offset (Header is 50px, each hour is 60px)
        const topPx = 50 + ((startHour - HOURS_START) * 60);
        const heightPx = durationHours * 60 - 4; // -4 for padding/gap

        const taskBlock = document.createElement('div');
        taskBlock.className = `week-task-block ${colorClass}`;
        taskBlock.style.top = `${topPx}px`;
        taskBlock.style.height = `${heightPx}px`;

        // If there are overlaps, cascade the block to the right so it isn't hidden
        if (cascadeLevel > 0) {
            const defaultLeft = `calc(5px + ${cascadeLevel * 25}px)`;
            const defaultWidth = `calc(100% - ${10 + cascadeLevel * 25}px)`;
            const defaultZIndex = cascadeLevel + 1;

            taskBlock.style.left = defaultLeft; // Indent right
            taskBlock.style.width = defaultWidth; // Shrink width
            taskBlock.style.boxShadow = "-3px 2px 10px rgba(0,0,0,0.15)"; // Drop shadow for depth
            taskBlock.style.zIndex = defaultZIndex;
            taskBlock.style.borderLeft = "1px solid rgba(255,255,255,0.4)";

            // Hover to expand overlapping tasks to full width
            taskBlock.addEventListener('mouseenter', () => {
                taskBlock.style.left = '4px';
                taskBlock.style.width = 'calc(100% - 8px)';
                taskBlock.style.zIndex = 50; // bring to front
            });

            // Revert back when mouse leaves
            taskBlock.addEventListener('mouseleave', () => {
                taskBlock.style.left = defaultLeft;
                taskBlock.style.width = defaultWidth;
                taskBlock.style.zIndex = defaultZIndex;
            });
        }

        // Format AM/PM display
        const sTime = formatHour(startHour);
        const eTime = formatHour(endHour);

        taskBlock.innerHTML = `
            <div class="week-task-title">${task.title || task.name || 'Untitled'}</div>
            <div class="week-task-time">${sTime} - ${eTime}</div>
        `;

        taskBlock.addEventListener('click', () => {
            // Link to task details if needed, or open modal
            if (typeof window.editTask === 'function') {
                window.editTask(task.id);
            } else {
                alert(`Task: ${task.title || task.name}`);
            }
        });

        dayCol.appendChild(taskBlock);
    });
}

function formatHour(h) {
    const ampm = h >= 12 ? 'PM' : 'AM';
    let dh = h % 12;
    if (dh === 0) dh = 12;
    return `${dh.toString().padStart(2, '0')}.00${ampm}`;
}

// ── MINI CALENDAR RENDER ──
function renderMiniCalendar() {
    miniCalendarGrid.innerHTML = '';

    const year = currentMiniMonth.getFullYear();
    const month = currentMiniMonth.getMonth();

    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    miniMonthYearText.textContent = `${monthNames[month]} ${year}`;

    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevDays = new Date(year, month, 0).getDate();

    // Previous month filler
    for (let i = firstDay; i > 0; i--) {
        const dayNum = prevDays - i + 1;
        miniCalendarGrid.appendChild(createMiniCell(dayNum, true, new Date(year, month - 1, dayNum)));
    }

    // Current month days
    for (let i = 1; i <= daysInMonth; i++) {
        const cellDate = new Date(year, month, i);
        // Check if this date falls within the currently selected week
        const isSelectedWeek = dateIsBetween(cellDate, currentWeekStart, addDays(currentWeekStart, 6));
        miniCalendarGrid.appendChild(createMiniCell(i, false, cellDate, isSelectedWeek));
    }

    // Next month filler
    const totalCells = firstDay + daysInMonth;
    const remaining = 42 - totalCells;
    for (let i = 1; i <= remaining; i++) {
        miniCalendarGrid.appendChild(createMiniCell(i, true, new Date(year, month + 1, i)));
    }
}

function createMiniCell(number, isOtherMonth, cellDate, isSelected = false) {
    const el = document.createElement('div');
    el.className = `mini-cell ${isOtherMonth ? 'other-month' : ''} ${isSelected && !isOtherMonth ? 'selected' : ''}`;
    el.textContent = number.toString().padStart(2, '0');

    el.addEventListener('click', () => {
        // Change weekView to the week containing this cellDate
        currentWeekStart = getStartOfWeek(cellDate);
        renderWeekGrid();
        renderMiniCalendar(); // Redraw selection
    });

    return el;
}

// ── TODAY'S EVENTS LIST ──
async function renderTodaysEvents() {
    todaysEventsList.innerHTML = '';

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todaysTasks = getTasksForDate(today);

    if (todaysTasks.length === 0) {
        todaysEventsList.innerHTML = `<div class="text-center text-muted small py-4">No events today.</div>`;
        return;
    }

    for (let i = 0; i < todaysTasks.length; i++) {
        const task = todaysTasks[i];

        // Similar deterministic time calculation
        const hash = task.id ? task.id.toString().split('').reduce((a, b) => a + b.charCodeAt(0), 0) : i;
        const hourOffset = hash % ((HOURS_END - 2) - HOURS_START);
        const startHour = HOURS_START + hourOffset;
        const durationHours = (hash % 3) + 1;
        const sTime = formatHour(startHour);
        const eTime = formatHour(startHour + durationHours);
        const colorClass = TASK_COLORS[hash % TASK_COLORS.length];

        // Extract hex color from class for bullet point (rough map)
        const dotColor = colorClass === 'task-color-orange' ? '#ffaa42' :
            colorClass === 'task-color-teal' ? '#38cfa8' :
                colorClass === 'task-color-blue' ? '#42a5f5' : '#b77ff3';

        // Avatar logic (using placeholder if ID unavailable)
        const empId = task.assignToEmployeeId;
        const avatarHtml = empId
            ? `<div class="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center" style="width:24px;height:24px;font-size:10px;">#${empId}</div>`
            : `<div class="rounded-circle bg-secondary text-white d-flex align-items-center justify-content-center" style="width:24px;height:24px;font-size:10px;">?</div>`;

        const el = document.createElement('div');
        el.className = 'sidebar-event';
        el.innerHTML = `
            <div class="sidebar-event-title d-flex align-items-center gap-2">
                ${task.title || task.name} 
                <span class="d-inline-block rounded-circle" style="width:6px;height:6px;background-color:${dotColor}"></span>
            </div>
            <div class="sidebar-event-time mb-2">${sTime} - ${eTime}</div>
            <div class="d-flex align-items-center gap-2 text-muted x-small">
                ${avatarHtml}
                <span>Assigned</span>
            </div>
        `;
        todaysEventsList.appendChild(el);
    }
}

// ── UTILITIES ──

function getTasksForDate(date) {
    return allTasks.filter(task => {
        const tDateString = task.dueDate || task.deadline;
        if (!tDateString) return false;

        // Parse the date string into a local Date object
        const d = new Date(tDateString);
        if (isNaN(d.getTime())) return false;

        // Compare the local year, month, and date
        return d.getFullYear() === date.getFullYear() &&
            d.getMonth() === date.getMonth() &&
            d.getDate() === date.getDate();
    });
}

function getStartOfWeek(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    const day = d.getDay();
    const diff = d.getDate() - day; // Adjust to Sunday
    return new Date(d.setDate(diff));
}

function addDays(date, days) {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    return d;
}

function dateIsBetween(date, start, end) {
    const t = date.getTime();
    return t >= start.getTime() && t <= end.getTime();
}

// ── EVENT LISTENERS (WEEK GRID) ──
prevWeekBtn.addEventListener('click', () => {
    currentWeekStart = addDays(currentWeekStart, -7);
    renderWeekGrid();
    renderMiniCalendar();
});

nextWeekBtn.addEventListener('click', () => {
    currentWeekStart = addDays(currentWeekStart, 7);
    renderWeekGrid();
    renderMiniCalendar();
});

todayBtn.addEventListener('click', () => {
    currentWeekStart = getStartOfWeek(new Date());
    currentMiniMonth = new Date(currentWeekStart);
    currentMiniMonth.setDate(1);
    renderWeekGrid();
    renderMiniCalendar();
});

// ── EVENT LISTENERS (MINI CALENDAR) ──
miniPrevBtn.addEventListener('click', () => {
    currentMiniMonth.setMonth(currentMiniMonth.getMonth() - 1);
    renderMiniCalendar();
});

miniNextBtn.addEventListener('click', () => {
    currentMiniMonth.setMonth(currentMiniMonth.getMonth() + 1);
    renderMiniCalendar();
});

// Start the module
document.addEventListener('DOMContentLoaded', initCalendar);
