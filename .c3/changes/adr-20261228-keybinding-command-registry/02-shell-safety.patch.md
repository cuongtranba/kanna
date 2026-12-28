---
target: c3-110
scope: block
base: c3-110#n13197@v1:sha256:5bc1de522b2b1ca875acd12219015142f1ded3cc041f958bcf37b3625b8f8a0c
---
| Global keybinding leak | A shortcut added through its own window keydown listener instead of useKeyCommands | The shortcut is missing from Settings and Search, or fires while typing | bun run check:arch (raw-keydown-listeners pin) and bun run test src/client/app/workspaceCommands.test.ts |
