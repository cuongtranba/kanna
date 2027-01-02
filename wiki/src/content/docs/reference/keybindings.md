---
title: Keybindings
description: Default keybindings and customization syntax.
---

Every page and action Kanna can open from the keyboard is one entry in a single list. Search (`Cmd+K`) offers each entry by name, **Settings → Keybindings** lets you give each one a shortcut, and a page added later joins both without further setup.

## Defaults

### Navigate

| Action | macOS | Linux / Windows |
|---|---|---|
| Go to Home | `Cmd+Ctrl+H` | `Ctrl+Alt+H` |
| Go to Projects | `Cmd+Ctrl+P` | `Ctrl+Alt+P` |
| Open Inbox | `Cmd+Ctrl+I` | `Ctrl+Alt+I` |
| Go to Automations | `Cmd+Ctrl+A` | `Ctrl+Alt+A` |
| Open Settings | `Cmd+Ctrl+S` | `Ctrl+Alt+S` |
| Open Cron jobs | none | none |
| Open Webhooks | none | none |

Each Settings section (**Open Settings: Models**, **Open Settings: Keybindings**, and so on) and each page a Kanna plugin adds to the sidebar is an entry too. They start without a shortcut; give them one under **Settings pages** and **Plugin pages**.

### Workspace and session

| Action | macOS | Linux / Windows |
|---|---|---|
| Toggle embedded terminal | `Cmd+J` | `Ctrl+\`` |
| Toggle right sidebar | `Cmd+B` | `Ctrl+B` |
| Open in Finder | `Cmd+Alt+F` | `Ctrl+Alt+F` |
| Open in editor | `Cmd+Shift+O` | `Ctrl+Shift+O` |
| Add split terminal | `Cmd+/` | `Ctrl+/` |
| Open project switcher (Search) | `Cmd+K` | `Ctrl+K` |
| Jump to sidebar session | `Cmd+Alt` | `Cmd+Alt` |
| New session in current project | `Cmd+Alt+N` | `Cmd+Alt+N` |
| Open add project | `Cmd+Alt+O` | `Cmd+Alt+O` |

### Panes and tabs

| Action | macOS | Linux / Windows |
|---|---|---|
| Focus pane left | `Cmd+Ctrl+←` | `Ctrl+Alt+←` |
| Focus pane right | `Cmd+Ctrl+→` | `Ctrl+Alt+→` |
| Focus pane up | `Cmd+Ctrl+↑` | `Ctrl+Alt+↑` |
| Focus pane down | `Cmd+Ctrl+↓` | `Ctrl+Alt+↓` |
| Split pane right | `Cmd+Ctrl+D` | `Ctrl+Alt+D` |
| Split pane down | `Cmd+Ctrl+E` | `Ctrl+Alt+E` |
| Close tab | `Cmd+Ctrl+W` | `Ctrl+Alt+Q` |
| Next tab | `Cmd+Ctrl+J` | `Ctrl+Alt+J` |
| Previous tab | `Cmd+Ctrl+K` | `Ctrl+Alt+K` |
| Switch to recent tab | `Alt+\`` | `Alt+\`` |
| Jump to tab by number | `Cmd+Ctrl` + `1`–`9` | `Ctrl+Alt` + `1`–`9` |
| Resize pane left | `Cmd+Ctrl+Shift+←` | `Ctrl+Alt+Shift+←` |
| Resize pane right | `Cmd+Ctrl+Shift+→` | `Ctrl+Alt+Shift+→` |
| Resize pane up | `Cmd+Ctrl+Shift+↑` | `Ctrl+Alt+Shift+↑` |
| Resize pane down | `Cmd+Ctrl+Shift+↓` | `Ctrl+Alt+Shift+↓` |

These act on the **focused pane** — the one you last clicked into. Pane focus is
shown by the coloured bar under that pane's active tab.

**Switch to recent tab** works like `Cmd+Tab` for tabs. Hold `Alt`, tap `` ` ``
to step back through the tabs you used most recently (add `Shift` to step
forward), then let go of `Alt` to switch. A quick tap-and-release flips between
your two latest tabs without the list ever appearing. The list spans every pane,
and each row's small layout map shows which pane the tab will open in. `Esc`
cancels.

With a tab focused in the tab strip, `Delete` closes it. A tab's × button only
answers the pointer, so `Delete` is the keyboard way to close a tab you have not
switched to. `Alt+Shift+←` and `Alt+Shift+→` move the focused tab one place
along its strip, and focus stays on it.

**Jump to tab by number**: hold the modifiers and the focused pane's tabs show
their numbers. Press a digit to jump. `9` always means the last tab, as in a
browser.

Resize moves the **divider** the way the arrow points, in 5% steps, stopping at
a pane's [minimum size](/features/chat-transcript/#split-panes--tabs) or 10% of
the split, whichever is larger. The divider travels the same way whichever of the two
panes beside it holds focus — so with focus on a right-hand pane, `→` slides the
divider right and narrows that pane. The same dividers drag by pointer or touch.

They deliberately avoid `Cmd+Alt`, which is the **Jump to sidebar session** modifier and
reveals the number-jump hints whenever it is held, and the `Ctrl+Shift` and
`Cmd+W` families, which browsers reserve and a page cannot intercept.

Because every default is a modifier combination, these keep working while a
terminal or the composer has focus. If you rebind one to a bare key, it is
suppressed while you are typing so it cannot swallow your keystrokes.

### Inbox

| Action | Key |
|---|---|
| Inbox: Next thread | `J` |
| Inbox: Previous thread | `K` |
| Inbox: Reply to thread | `R` |
| Inbox: Archive thread | `E` |
| Inbox: Mark read or unread | `U` |
| Inbox: Select thread | `X` |
| Inbox: Snooze thread | `H` |
| Inbox: Send agent proposal | `A` |
| Inbox: Close thread | `Esc` (clears the selection first) |
| Inbox: Search | `/` |
| Inbox: Show shortcuts | `Shift+?` |

These are bare keys, so they work only on the Inbox page and are suppressed while
you type in the reply box or any other input. See
[the Inbox guide](/guides/user/inbox/#keyboard-shortcuts).

## Customization

**Settings → Keybindings** has a field for each action, grouped as Navigate, Workspace, Session, Panes and tabs, Inbox, Settings pages and Plugin pages. Type one or more shortcuts separated by commas and press **Enter** or leave the field to save. A shortcut Kanna cannot read is refused with an error. Clear the field to leave the action without a shortcut.

Binding syntax: `cmd+k`, `ctrl+shift+p`. Supported modifiers: `cmd`/`meta`, `ctrl`/`control`, `alt`/`option`, `shift`.

When two actions share a shortcut, both rows say which other action uses it. Kanna still saves the shortcut, because some pairs never meet: the bare Inbox keys only work on the Inbox page.

## Reset

An action you changed shows **Restore:** and its default shortcut, or **Restore: none** when it has no default; click it to go back.
