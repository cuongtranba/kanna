---
target: c3-226
scope: block
base: c3-226#n15664@v1:sha256:38bd1df872b83c6899e2b26aff73a7fd49d4ae7f01dbe78e58d96ce4fa1f43e9
---
| offer_download tool | OUT | Takes a path argument (and a label for the link) and resolves it with resolveExistingBoundFile across the same bound roots as preview_file, refusing a path outside all of them. Builds the content URL via buildLocalFileContentUrl (/api/local-file?path=<abs>) for every root, exactly as preview_file does, because a chat's primary root is its own worktree and /api/projects/:id/files resolves against the project's localPath. Returns a {kind:"download_offer", contentUrl, relativePath, fileName, displayName, size, mimeType} result rendered as a download card; for an offer recorded before adr-20270101-offer-download-worktree-url the card derives the local-file URL from an absolute path argument. Read-only: does not touch the durable approval protocol | c3-303 | src/server/kanna-mcp.ts, src/server/project-file-path.ts, src/client/components/messages/OfferDownloadMessage.tsx |
