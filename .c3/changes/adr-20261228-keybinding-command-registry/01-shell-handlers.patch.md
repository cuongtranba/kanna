---
target: c3-110
scope: block
base: c3-110#n13188@v1:sha256:b15ddbda78ea98c69dfa565f0dc4846ab19266a659a77f091971b1ca5b30da65
---
| Global keybinding handlers | OUT | Every shortcut is one keybinding action in KEYBINDING\_DEFINITIONS (label, group, defaults). useKeyCommands is the one hook that matches a keydown to a table of action handlers, skips a bare key while the user types and claims the key only when the handler acts. App mounts it for the navigation commands that workspaceCommands derives for every fixed page, settings section and plugin page; the quick switcher, sidebar, chat page and inbox mount their own tables. The sidebar number jump and the recent-tab switcher keep their own listeners because they follow held modifiers | c3-111, c3-118 | src/client/hooks/useKeyCommands.ts, src/client/app/workspaceCommands.ts |
