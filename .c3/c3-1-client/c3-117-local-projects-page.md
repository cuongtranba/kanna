---
id: c3-117
c3-version: 4
c3-seal: 7eb51c4480f076c7871bac97d799c815dc281637bd690b2f46240b2e59bbcf54
title: local-projects-page
type: component
category: feature
parent: c3-1
goal: List projects auto-discovered from local Claude and Codex history so users can open them into Kanna.
uses:
    - ref-local-first-data
    - ref-ws-subscription
---

# local-projects-page

## Goal

List projects auto-discovered from local Claude and Codex history so users can open them into Kanna.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-1 (client) |
| Parent Goal Slice | "drag-to-reorder projects" — onboarding surface that bootstraps the project list |
| Category | feature |
| Lifecycle | /projects shows ProjectsDirectoryPage as a page tab; LocalProjectsPage is its offline fallback when nothing is loaded |
| Replaceability | Layout replaceable; discovery feed contract preserved |

## Purpose

Lists projects auto-discovered from local Claude and Codex history; lets the user open a project into Kanna or create a new one. Non-goals: discovery itself (server), project removal, agent history mutation.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | App-shell mounted; socket subscribed | c3-110 |
| Input — discovery feed | local-projects snapshot from server; each entry has source saved or discovered | c3-214 |
| Input — primitives | Cards, dialogs, buttons | c3-103 |
| Internal state | Search query, gallery or list layout | c3-117 |
| Initialization | Subscribed once for the whole app in useAppGlobalState; the page only reads the snapshot | ref-ws-subscription |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | User opens a saved or discovered project on its project page with one click | c3-1 |
| Primary path | Render discovered list → click → emit project.open → go to the project page | c3-208 |
| Alternate — create project | Modal takes a name (project.create) or an existing folder path (project.open), then a chat is created in it | c3-117 |
| Alternate — empty state | "No projects yet" with a hint to add or open one; the discovered section says no other folders have agent history | c3-117 |
| Failure — open reject | Show banner; retain list state | c3-117 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-ws-subscription | ref | Subscribe to discovery projection | must follow | One app-wide subscription |
| ref-local-first-data | ref | Read only local discovery data | must follow | No cloud lookup |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| <ProjectsDirectoryPage> route | OUT | Mounts at /projects; falls back to <LocalProjectsPage> when offline with nothing loaded | c3-110 | src/client/app/ProjectsDirectoryPage.tsx |
| project.open command | OUT | Emits via socket with project path | c3-208 | src/client/app/ProjectsDirectoryPage.tsx |
| <NewProjectModal> | OUT | Drives project.create for a new folder and project.open for an existing one | c3-208 | src/client/components/NewProjectModal.tsx |
| <SessionStartComposer> | OUT | Starts a session from Home or a project page through the shared Composer with exactly the settings it shows. Attached files stay in the browser with the draft and upload to the session's project right before chat.send; a failed upload sends nothing and keeps the draft | c3-115 | src/client/app/SessionStartComposer.tsx |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Stale list after rescan | Subscription drop unhandled | List doesn't refresh after directory change | bun run check + smoke src/client/app/ProjectsDirectoryPage.tsx |
| Create regression | Modal validation regression | User cannot create new project | bun run check + smoke src/client/components/NewProjectModal.tsx |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/client/app/LocalProjectsPage.tsx | c3-117 Contract | Layout detail | src/client/app/LocalProjectsPage.tsx |
| src/client/app/ProjectsDirectoryPage.tsx | c3-117 Contract | Layout detail | src/client/app/ProjectsDirectoryPage.tsx |
| src/client/components/NewProjectModal.tsx | c3-117 Contract | Form layout detail | src/client/components/NewProjectModal.tsx |
