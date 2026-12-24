---
target: c3-201
scope: block
base: c3-201#n13502@v1:sha256:bfc2f8942590b9dcd100a43a1c000b8956bec3b3c0ced2a81c74d91437eaa385
---
| kanna CLI | IN | Accepts documented flags (--port, --share, --password, ...). --password-file and --cloudflared-token-file read the secret from a file, so it stays out of the process list; a missing or empty file refuses to start | c3-2 | src/server/cli.ts, src/server/cli-runtime.ts |
