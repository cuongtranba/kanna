---
target: rule-strong-typing
scope: block
base: rule-strong-typing#n17123@v1:sha256:61ad33007bbfca919d5390f78e9be441388383722baff2bd0ddb1083618b6968
---

| const event = JSON.parse(line) as Record<string, unknown> | Parse into a named StoreEvent union via runtime guard | Read-model projection compiles but crashes when shape drifts |
