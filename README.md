# DeskFlow — Staff Issue Ticketing System

An internal staff helpdesk and issue-tracking web app centered on **queues**, **assignments**, **enforced status workflows**, **internal notes**, and an **audit timeline**.

## Features

- **Queues & SLA Tracking**: Pre-configured queues (`IT Support`, `Facilities`, `Security & Access`, `HR & Payroll`) with per-queue SLA targets, live open/unassigned counts, and admin queue creation.
- **Assignments & Triage**: Claim unassigned tickets in one click, reassign across agents, transfer queues, and adjust priorities.
- **Enforced Status Workflows**: Structured lifecycle (`New` → `Triaged` → `In Progress` → `Waiting on Staff` → `Resolved` → `Closed`, plus `Reopen`) enforced on both the API and UI.
- **Public Replies & Internal Notes**: Agents and admins can leave private internal notes that are automatically hidden from staff requesters.
- **Audit Timeline**: Every creation, assignment, queue transfer, priority change, and status transition is logged chronologically.
- **Role Switcher**: Switch between Admin, Support Agent, and Staff Requester personas in the sidebar to test every workflow without a login wall.
- **SQLite Persistence**: Uses Node's built-in `node:sqlite` (`data/ticketing.db`) with automatic schema initialization and seed data on first run.

## Getting Started

```bash
npm install
npm run dev
```

- Frontend (Vite): `http://localhost:5173`
- Backend API (Express): `http://localhost:3001`

## Scripts

- `npm run dev` — Run API and Vite dev server together
- `npm run build` — Type-check with `tsc --noEmit` and build production frontend into `dist/`
- `npm start` — Run Express server (serves both `/api` and built `dist/` static assets)
- `npm test` — Run backend API and workflow integration tests
