/**
 * api-config.js
 * ─────────────────────────────────────────────
 * Central place for ALL API endpoint URLs used across the app.
 * Import this file before any other JS file that makes API calls.
 *
 * Base URL: https://api.alloy.shardeen.com/api/v1.0/
 */

// ─────────────────────────────────────────────
// PROJECT APIs
// Used in: projects.js, project-details.js
// ─────────────────────────────────────────────
const PROJECT_ADD_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project/add";
const PROJECT_GET_BY_ID_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project/get-by-id";
const PROJECT_GET_BY_QUERY_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project/get-by-query";
const PROJECT_UPDATE_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project/update";
const PROJECT_DELETE_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project/delete";

// ─────────────────────────────────────────────
// EMPLOYEE / HR APIs
// Used in: app.js, projects.js, team.js, manager-dropdown.js
// ─────────────────────────────────────────────
const PROJECT_EMPLOYEE_API = "https://api.alloy.shardeen.com/api/v1.0/hr/employee/get-by-query"; // Get list of employees (paginated)
const EMPLOYEE_GET_BY_ID_API = "https://api.alloy.shardeen.com/api/v1.0/hr/employee/get-by-id";  // Get single employee by ID
const EMPLOYEE_ADD_API = "https://api.alloy.shardeen.com/api/v1.0/hr/employee/add";          // Add a new employee

// ─────────────────────────────────────────────
// CLIENT API (External - DummyJSON)
// Used in: client-dropdown.js, projects.js, project-details.js
// Note: This is a public mock API, no auth required.
// ─────────────────────────────────────────────
const CLIENT_API = "https://dummyjson.com/users"; // GET /users or /users/search?q=...

// ─────────────────────────────────────────────
// PROJECT TEAM APIs
// Used in: team.js
// ─────────────────────────────────────────────
const PROJECT_TEAM_ADD_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project-team/add";
const PROJECT_TEAM_UPDATE_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project-team/update";
const PROJECT_TEAM_DELETE_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project-team/delete";
const PROJECT_TEAM_GET_BY_ID_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project-team/get-by-id";
const PROJECT_TEAM_GET_BY_QUERY_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project-team/get-by-query";

// ─────────────────────────────────────────────
// PROJECT TEAM MEMBER APIs
// Used in: team.js
// ─────────────────────────────────────────────
const PROJECT_TEAM_MEMBER_ADD_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project-team/project-team-members/add-member";
const PROJECT_TEAM_MEMBER_ADD_ROLE_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project-team/project-team-members/add-role";
const PROJECT_TEAM_MEMBER_GET_BY_QUERY_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project-team/project-team-members/get-by-query";
const PROJECT_TEAM_MEMBER_GET_BY_ID_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project-team/project-team-members/get-by-id";
const PROJECT_TEAM_MEMBER_DELETE_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project-team/project-team-members/delete";

// ─────────────────────────────────────────────
// PROJECT TEAM ROLE APIs
// Used in: team.js
// ─────────────────────────────────────────────
const PROJECT_TEAM_ROLE_ADD_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project-team-role/add";
const PROJECT_TEAM_ROLE_GET_BY_QUERY_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project-team-role/get-by-query";
const PROJECT_TEAM_ROLE_UPDATE_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project-team-role/update";
const PROJECT_TEAM_ROLE_DELETE_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/project-team-role/delete";

// ─────────────────────────────────────────────
// TASK APIs
// Used in: app.js
// ─────────────────────────────────────────────
const TASK_ADD_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/task/add";
const TASK_GET_BY_QUERY_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/task/get-by-query";
const TASK_GET_BY_ID_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/task/get-by-id";
const TASK_UPDATE_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/task/update";
const TASK_DELETE_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/task/delete";

// Task Status APIs — each status has its own dedicated endpoint
// IMPORTANT: Tasks can only be deleted when in "To Do" status.
const TASK_STATUS_TODO_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/status/update-to-todo";   // Move task → To Do
const TASK_STATUS_DOING_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/status/update-to-doing"; // Move task → In Progress
const TASK_STATUS_DONE_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/status/update-to-done";  // Move task → Done
const TASK_STATUS_GET_BY_QUERY_API = "https://api.alloy.shardeen.com/api/v1.0/project-management/task-status/get-by-query"; // List all statuses


// ─────────────────────────────────────────────
// LOCAL STORAGE KEYS (legacy, kept for reference)
// ─────────────────────────────────────────────
const PROJECT_STORAGE_KEY = 'shardeen_projects'; // No longer actively used (API replaces local storage)
