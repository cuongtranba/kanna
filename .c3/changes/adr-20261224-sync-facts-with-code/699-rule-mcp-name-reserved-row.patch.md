---
target: rule-mcp-name-reserved
scope: block
base: rule-mcp-name-reserved#n17094@v1:sha256:b9deb9af97a154a720f02deedd3255099181da26f06e51ffbeb9e71051c12850
---

| Skip name check in buildUserMcpServers because validateMcpShape already rejects it | Keep the filter at both sites | Defense-in-depth: storage validation can be bypassed by direct edits to settings.json or migration gaps |
