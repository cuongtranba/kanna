---
target: c3-226
scope: insert
base: c3-226#n14545@v1:sha256:324b82bfef0505addcf0330d4f02506137de99b10feb875a7b723e330abcc33a
---
| offer_download tool | OUT | Takes a path argument (and a label for the link) and resolves it with resolveExistingBoundFile across the same bound roots as preview_file, refusing a path outside all of them. A primary-root file gets the project-scoped content URL (buildProjectFileContentUrl); a file in an additional root gets the local-file URL, because /api/projects/:id/files resolves against the project's localPath, not a stack binding's worktreePath. Returns a {kind:"download_offer", contentUrl, relativePath, fileName, displayName, size, mimeType} result rendered as a download card. Read-only: does not touch the durable approval protocol | c3-303 | src/server/kanna-mcp.ts, src/server/project-file-path.ts |
