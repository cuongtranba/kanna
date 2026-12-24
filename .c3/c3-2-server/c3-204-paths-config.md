---
id: c3-204
c3-version: 4
c3-seal: f5f3291c5eb51aa74b84c6d4a34bd6735e79683fd874d0d66f6a68374ca9f635
title: paths-config
type: component
category: foundation
parent: c3-2
goal: Resolve project paths, the `.kanna` folders inside a project and the roots a subagent may reach, and name the host machine.
uses:
    - ref-local-first-data
---

# paths-config

## Goal

Resolve project paths, the `.kanna` folders inside a project and the roots a subagent may reach, and name the host machine.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Centralize project path resolution and containment" |
| Category | foundation |
| Lifecycle | Pure module, evaluated on first import |
| Replaceability | Replaceable provided path-resolver function names preserved |

## Purpose

Owns the mapping from a project path to its absolute form and its `.kanna` uploads, exports and outputs folders, the per-chat subagent results folder, the subagent root check, the containment predicate and the machine display name. The data dir comes from branding (c3-305) and the log and snapshot file names from the event store layout (c3-206). Non-goals: persistence, schema decisions.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | OS user home resolvable | c3-204 |
| Input — data dir | Passed in by the caller, computed by getDataDir in branding | c3-305 |
| Internal state | None — pure functions | c3-204 |
| Initialization | Imported lazily by consumers | c3-204 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Server reads/writes consistent paths everywhere | c3-2 |
| Primary path | Consumer calls resolveLocalPath(localPath), which expands a leading ~ and returns an absolute path | c3-208 |
| Alternate — subagent results | subagentResultsDir(dataDir, projectId, chatId, runId) names the folder under the data dir | c3-206 |
| Alternate — uploads dir | getProjectUploadDir(localPath) returns the project's .kanna/uploads for attachments | c3-217 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-local-first-data | ref | All paths are on the local disk, in the project folder or under ~/.kanna/data | must follow | No remote storage roots |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Path helpers | OUT | resolveLocalPath, projectKannaDir, projectKannaSubdir, getProjectUploadDir and getProjectExportDir return absolute paths for a project; projectUploadRelativePath returns the ./.kanna/uploads form | c3-217 | src/server/paths.ts |
| getMachineDisplayName | OUT | Returns the macOS computer name, else the hostname without .local or .lan; a display name, not a stable id | c3-207 | src/server/machine-name.adapter.ts |
| resolveSubagentRoots | OUT | Resolves workingDir + allowedPaths against parent cwd via injected realpath fn; rejects absolute paths, tilde, parent-escape (lexical + realpath); returns { cwd, allowedPaths } with canonical absolute roots | c3-210 | src/server/paths.ts |
| paths-fs.adapter realpathAdapter | OUT | Sole node:fs realpath wrapper feeding resolveSubagentRoots; defensive fallback to input on errno | c3-204 | src/server/paths-fs.adapter.ts |
| Path containment | OUT | isPathInside(root, candidate) and isInsideAny(roots, candidate) are the one containment predicate (a candidate equal to the root counts as inside); every caller (permission-gate, paths.ts, project-file-path.ts, the remote MCP file tools and the genui dataset reader among them) calls it instead of re-deriving relative-path checks | c3-226 | src/server/path-containment.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Path drift | New consumer hard-codes string instead of helper | grep finds raw ~/.kanna/data literals | bun run check + audit src/server/ |
| Layout break on rename | Folder rename without migration | Existing data inaccessible | bun run check against src/server/paths.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/paths.ts | c3-204 Contract | Path detail | src/server/paths.ts |
