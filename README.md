# FlowSignal

FlowSignal is a full-stack agile sprint board built around one practical engineering-team problem: **blockers and stalled work often stay vague or invisible until a sprint is already at risk**.

A dependency on another team, a missing test environment, an unclear review request, or a pending decision can quietly hold up delivery. A status column alone does not explain what is preventing progress or what should happen next. FlowSignal makes those details part of the team's shared workflow: when work is blocked, record the constraint, agree on a next action, and make its waiting time visible.

The product is intentionally **blocker-first, not people-scoring**. It highlights work that may need attention; it does not rank developers, judge individual productivity, or claim to forecast a team's delivery with certainty.

## What this project demonstrates

- **Frontend:** responsive browser UI built with semantic HTML, CSS, and vanilla JavaScript.
- **Backend:** JSON REST API built with Node.js's built-in HTTP, filesystem, and crypto modules.
- **Persistence:** local JSON-file storage with serialized mutations and atomic file replacement.
- **Testing:** Node's built-in test runner with HTTP integration tests.
- **Agile product thinking:** sprint goal, lightweight estimates, a shared workflow, actionable blockers, daily check-in prompts, and acceptance criteria.

There are no third-party runtime packages, frontend frameworks, remote fonts, or external APIs.

## The industry problem and proposed solution

### Problem

Small engineering teams can have work distributed across stand-ups, issue trackers, code reviews, chat, and people's memory. A ticket marked “blocked” may not explain:

1. What dependency or constraint is preventing progress?
2. How long has the work been waiting?
3. What is the smallest useful next action?
4. Who or which team can help with that action?

When those answers are missing, the team may discover a delivery risk late or spend a stand-up reconstructing context.

### FlowSignal's approach

FlowSignal combines a simple sprint board with a structured blocker handoff:

- Work is grouped into **Backlog**, **In progress**, **Blocked**, **In review**, and **Done**.
- Moving work to **Blocked** requires both a blocker detail and a next action.
- Blocked time is visible on the card; items blocked for at least 24 hours are highlighted.
- In-progress and in-review items unchanged for at least 48 hours are included in the aging-work signal.
- Sprint points, completed points, active work in progress, and long-lived blockers are summarized for the team.
- Daily prompts keep discussion focused on movement and the next helpful action, rather than individual performance.

These age thresholds are configurable only by changing the code; they are demo defaults intended to prompt a conversation, not universal definitions of “stale.”

## Roles and example scenarios

FlowSignal is designed for a small product-engineering team using a shared sprint board:

- **Developer:** adds a small, outcome-focused work item and updates its workflow state.
- **Reviewer:** moves a finished implementation to review, then marks it done after the team accepts it.
- **Teammate or facilitator:** records a concrete blocker and a next action when work cannot move.
- **Product owner or team lead:** uses the sprint goal and aggregate flow signals to discuss scope or dependencies with the team.

These are example roles, not separate permission levels. The current prototype has one shared local board and no user accounts.

## Getting started

### Requirements

- Node.js **18 or newer**
- npm, included with Node.js
- A modern browser

No dependency installation is needed.

### Start the app

From the repository root in PowerShell:

```powershell
Set-Location ".\project 8"
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). The server binds to loopback (`127.0.0.1`), so the demo is available on the same computer, not as a public network service. Stop it with **Ctrl+C** in the terminal.

To select a different local port in PowerShell:

```powershell
$env:PORT = "3001"
npm start
```

Then open `http://127.0.0.1:3001`.

### First run and saved data

On its first start, the server creates `data/board.json` and fills it with the sample sprint. Changes made in the UI are written to that file and remain available after a server restart. The server does not expose the data directory as a static web route.

To restore the original sample board, stop the server and remove **only** `data/board.json` from the Project 8 folder. The next `npm start` recreates it. This permanently deletes the current local board, so copy the file first if you need to keep your data.

## How to use the board

1. **Review the sprint goal.** The top of the board shows the current sprint name, date range, and goal.
2. **Inspect flow signals.** Check committed points, completed points, active work in progress, and long-lived blockers.
3. **Find a work item.** Use the board search to filter by item ID, title, summary, or owner. Press **Ctrl+K** (or **⌘+K** on macOS) to focus search.
4. **Create backlog work.** Select **Add work item**, then provide a title, short outcome description, owner or team, type, and estimate.
5. **Move work through the workflow.** Use a card's status menu to move it to Backlog, In progress, Blocked, In review, or Done.
6. **Make a blocker actionable.** When choosing Blocked, enter the constraint and a concrete next action. Both are required before the change is saved.
7. **Resolve a blocker.** Move the work item to another status when it can proceed. Leaving Blocked clears its blocker note, next action, and blocked timer.
8. **Use the daily check-in prompts.** Ask what moved, what is blocked, and which next action would help unblock it.

The included sprint and six initial work items are illustrative product-development examples, not real team activity. New items begin in Backlog. The board does not currently support editing an existing item's title, owner, estimate, or description.

## Workflow and metrics

### Work item lifecycle

The board supports five states:

| State | Meaning |
|---|---|
| **Backlog** | Candidate work that is not included in the committed-points total. |
| **In progress** | Work currently being implemented. |
| **Blocked** | Work that cannot move until a constraint is addressed. A blocker detail and next action are required. |
| **In review** | Work awaiting review or acceptance. |
| **Done** | Work the team considers complete. |

Moving an item out of Blocked clears its blocker-specific data. Moving an item to Done records a completion timestamp. Reopening a Done item clears that completion timestamp.

### What the dashboard counts

- **Committed points:** the sum of estimates for every item except Backlog. This includes items already Done.
- **Done:** estimated points in the Done state, shown against committed points.
- **Progress:** completed points divided by committed points, rounded to the nearest whole percent. It is a simple sprint snapshot, not a velocity forecast.
- **Active WIP:** count of items in In progress plus In review. Blocked work is shown separately.
- **Blocked ≥ 24h:** count of Blocked items whose current blocked period is at least 24 hours old.
- **Aging signal:** count of Blocked items at least 24 hours old plus In progress or In review items whose status has not changed in at least 48 hours.

The blocked queue is sorted with the longest-waiting items first. Moving an item out of Blocked resets its blocked timer; blocking it again starts a new timer.

## Agile approach and first-sprint backlog

The product uses a lightweight Scrum-inspired loop. It is a support tool for team conversations, not a replacement for a team's chosen Agile process.

### Sprint planning

- Start with a clear sprint goal.
- Keep candidate work in Backlog until the team commits to it.
- Use Fibonacci-style estimates of **1, 2, 3, 5, 8, or 13** points.
- Make active work and its owner visible to the team.

### Daily inspection

- Check which items moved since the previous check-in.
- Review blockers and aging items.
- Agree on one specific next action and who can help.
- Revisit scope or dependencies when the sprint goal is at risk.

### Review and retrospective

- Move work to Done only when the team considers it complete.
- Compare completed work with the sprint goal.
- Discuss which dependency, review handoff, or workflow policy the team should improve next.

### Initial user stories and acceptance criteria

| User story | Acceptance criteria |
|---|---|
| As a developer, I want one shared view of the sprint so I can understand current work without reconstructing it from multiple conversations. | Items are grouped by workflow state; each card shows its title, summary, estimate, type, owner, and time in its current state. |
| As a teammate, I want blocked work to include a next action so the team can respond instead of only recording a problem. | A Blocked transition cannot be saved without a blocker detail and a next action; the card shows both and the blocked duration. |
| As a facilitator, I want to notice aging work without ranking individuals. | The board highlights the documented age thresholds and reports team-flow counts without individual productivity scores. |
| As a team, we want to add small backlog items with lightweight estimates. | The form accepts a title, summary, owner, type, and supported Fibonacci estimate; the item appears in Backlog. |

## Technical architecture

```text
Browser (public/)
    │ same-origin fetch
    ▼
Node.js HTTP server (server.js)
    │ validated, serialized mutations
    ▼
Local JSON file (data/board.json)
```

### Project layout

| Path | Purpose |
|---|---|
| `server.js` | Starts the local HTTP server, serves the app, validates API requests, calculates metrics, and persists updates. |
| `public/index.html` | Accessible page structure, sprint board, forms, and dialogs. |
| `public/styles.css` | Responsive visual design and mobile layout. |
| `public/app.js` | Browser rendering, search, form submission, status changes, and API error feedback. |
| `tests/server.test.js` | Integration tests for the server, data validation, blocker lifecycle, metrics, and writes. |
| `package.json` | Start and test scripts; declares Node.js 18 as the minimum runtime. |
| `data/board.json` | Generated local board data. Created on first startup and intentionally not included as source code. |

### API reference

All endpoints are served from the same origin. API responses use JSON.

| Method and path | Purpose | Successful response |
|---|---|---|
| `GET /api/board` | Read the sprint, all work items, and calculated metrics. | `200` with `{ sprint, items, metrics }` |
| `POST /api/items` | Create a work item in Backlog. | `201` with `{ item }` |
| `PATCH /api/items/:id` | Move an item to a workflow state; include blocker fields when moving it to Blocked. | `200` with `{ item }` |

Example work-item creation:

```json
{
  "title": "Expose deployment preview health",
  "summary": "Show whether a preview environment is ready before QA begins.",
  "owner": "Platform team",
  "type": "story",
  "points": 5
}
```

Example blocker update:

```json
{
  "status": "blocked",
  "blockerNote": "The shared test environment is not available.",
  "nextAction": "Platform team to share a test window."
}
```

Supported work types are `story`, `bug`, and `chore`. Titles are limited to 90 characters, summaries to 240, owners to 40, and blocker details and next actions to 180 characters each. Invalid fields and workflow states receive a 4xx JSON error with an explanatory message. Request bodies are limited to 16 KiB.

### Data and persistence decisions

- The server uses a versioned JSON board document and creates a sample board if the file does not exist.
- A serialized mutation queue prevents simultaneous requests from overwriting one another in this single process.
- Each successful mutation is written to a temporary file and renamed over the board file so readers do not observe a partially written JSON document.
- This persistence layer is intended for a local single-process demonstration. It is not a substitute for a transactional database or multi-instance coordination.
- The browser receives the shared board from the API; it does not store a separate copy in local storage.

## Run the tests

From the Project 8 folder:

```powershell
npm test
```

The tests use Node's built-in test runner and temporary data files. They cover:

- Serving the dashboard and initializing demo sprint data.
- Sprint metric calculations.
- Creating items concurrently without losing either write.
- Requiring a blocker reason and next action.
- Aging a blocker and clearing its blocker fields when work resumes.
- Rejecting invalid work item fields and workflow states.

No package install or database service is needed to run the test suite.

## Privacy, security, and limitations

- The app binds to `127.0.0.1` by default and has no authentication or multi-user permissions.
- Board data is stored in a local JSON file and is not sent to an external service.
- The server serves only an explicit list of frontend files and adds basic content-security and content-type headers.
- User-provided text is validated by the API and escaped before being inserted into browser-rendered markup.
- The current version has one demo sprint, sample users, and sample work items. It does not integrate with GitHub, Jira, Slack, CI/CD systems, or identity providers.
- It has no role-based permissions, audit history, import/export, database migration system, real-time collaboration, notifications, or configurable sprint settings.
- The age thresholds and point totals are simple workflow aids. They do not prove that a work item is at risk or that a team is delivering well.

Before using this with a real team or exposing it to a network, add authentication and authorization, use a database with migrations and backups, define audit and retention rules, add operational monitoring, and validate the workflow with the engineering teams who would use it. Keep blocker conversations focused on resolving constraints rather than evaluating individuals.
