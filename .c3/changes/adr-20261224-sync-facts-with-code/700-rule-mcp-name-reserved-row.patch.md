---
target: rule-mcp-name-reserved
scope: block
base: rule-mcp-name-reserved#n17096@v1:sha256:46dacf5430360e7c31135c51a4a365cb1a3073af89f072c5b3455e08ae802ef9
---

| Only enforce at the API route level | Enforce at storage + the SDK build function | The build function receives McpServerConfig rows read from settings; it must not trust that storage already validated |
