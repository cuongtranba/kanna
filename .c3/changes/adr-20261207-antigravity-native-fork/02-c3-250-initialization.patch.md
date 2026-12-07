---
target: c3-250
scope: block
base: c3-250#n15401@v1:sha256:73d941e8e431aa171aece4c60683dcef8e89dba256a367a48dd2c7d572e74b8d
---
| Initialization | Lazy spawn on the first Antigravity turn; session/new and session/fork carry developer instructions in \_meta.antigravity.systemPrompt.append; session/new, session/fork and session/resume mcpServers carry every enabled custom MCP server from the injected ResolveCustomMcpServers port (stdio and http only, every scope), followed by the agent-tools bridge grant for a main scope only (see adr-20261119-custom-mcp-for-codex-and-antigravity) | c3-210 |
