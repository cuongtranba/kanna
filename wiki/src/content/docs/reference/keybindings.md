---
title: Keybindings
description: Default keybindings and customization syntax.
---

## Defaults

| Action | macOS | Linux / Windows |
|---|---|---|
| Toggle Embedded Terminal | `Cmd+J` | `Ctrl+\`` |
| Toggle Right Sidebar | `Cmd+B` | `Ctrl+B` |
| Open In Finder | `Cmd+Alt+F` | `Ctrl+Alt+F` |
| Open In Editor | `Cmd+Shift+O` | `Ctrl+Shift+O` |
| Add Split Terminal | `Cmd+/` | `Ctrl+/` |
| Open Project Switcher (Search) | `Cmd+K` | `Ctrl+K` |
| Jump To Sidebar Chat | `Cmd+Alt` | `Cmd+Alt` |
| New Chat In Current Project | `Cmd+Alt+N` | `Cmd+Alt+N` |
| Open Add Project | `Cmd+Alt+O` | `Cmd+Alt+O` |
| New Stack | `Cmd+Alt+W` | `Cmd+Alt+W` |
| New Stack Chat | `Cmd+Alt+Shift+N` | `Cmd+Alt+Shift+N` |
| Jump To Stacks | `G S` | `G S` |

### Panes and tabs

| Action | macOS | Linux / Windows |
|---|---|---|
| Focus Pane Left | `Cmd+Ctrl+←` | `Ctrl+Alt+←` |
| Focus Pane Right | `Cmd+Ctrl+→` | `Ctrl+Alt+→` |
| Focus Pane Up | `Cmd+Ctrl+↑` | `Ctrl+Alt+↑` |
| Focus Pane Down | `Cmd+Ctrl+↓` | `Ctrl+Alt+↓` |
| Split Pane Right | `Cmd+Ctrl+D` | `Ctrl+Alt+D` |
| Split Pane Down | `Cmd+Ctrl+E` | `Ctrl+Alt+E` |
| Close Tab | `Cmd+Ctrl+W` | `Ctrl+Alt+Q` |
| Next Tab | `Cmd+Ctrl+J` | `Ctrl+Alt+J` |
| Previous Tab | `Cmd+Ctrl+K` | `Ctrl+Alt+K` |
| Switch To Recent Tab | `Alt+\`` | `Alt+\`` |
| Jump To Tab By Number | `Cmd+Ctrl` + `1`–`9` | `Ctrl+Alt` + `1`–`9` |
| Resize Pane Left | `Cmd+Ctrl+Shift+←` | `Ctrl+Alt+Shift+←` |
| Resize Pane Right | `Cmd+Ctrl+Shift+→` | `Ctrl+Alt+Shift+→` |
| Resize Pane Up | `Cmd+Ctrl+Shift+↑` | `Ctrl+Alt+Shift+↑` |
| Resize Pane Down | `Cmd+Ctrl+Shift+↓` | `Ctrl+Alt+Shift+↓` |

These act on the **focused pane** — the one you last clicked into. Pane focus is
shown by the accent bar above that pane's active tab.

**Switch To Recent Tab** works like `Cmd+Tab` for tabs. Hold `Alt`, tap `` ` ``
to step back through the tabs you used most recently (add `Shift` to step
forward), then let go of `Alt` to switch. A quick tap-and-release flips between
your two latest tabs without the list ever appearing. The list spans every pane,
and each row's small layout map shows which pane the tab will open in. `Esc`
cancels.

With a tab focused in the tab strip, `Delete` closes it. A tab's × button only
answers the pointer, so `Delete` is the keyboard way to close a tab you have not
switched to. `Alt+Shift+←` and `Alt+Shift+→` move the focused tab one place
along its strip, and focus stays on it.

**Jump To Tab By Number**: hold the modifiers and the focused pane's tabs show
their numbers. Press a digit to jump. `9` always means the last tab, as in a
browser.

Resize moves the **divider** the way the arrow points, in 5% steps, stopping at
a pane's [minimum size](/features/chat-transcript/#split-panes--tabs) or 10% of
the split, whichever is larger. The divider travels the same way whichever of the two
panes beside it holds focus — so with focus on a right-hand pane, `→` slides the
divider right and narrows that pane. The same dividers drag by pointer or touch.

They deliberately avoid `Cmd+Alt`, which is the Jump To Sidebar Chat modifier and
reveals the number-jump hints whenever it is held, and the `Ctrl+Shift` and
`Cmd+W` families, which browsers reserve and a page cannot intercept.

Because every default is a modifier combination, these keep working while a
terminal or the composer has focus. If you rebind one to a bare key, it is
suppressed while you are typing so it cannot swallow your keystrokes.

### Inbox

| Action | Key |
|---|---|
| Inbox: Next Thread | `J` |
| Inbox: Previous Thread | `K` |
| Inbox: Reply To Thread | `R` |
| Inbox: Archive Thread | `E` |
| Inbox: Mark Read Or Unread | `U` |
| Inbox: Select Thread | `X` |
| Inbox: Snooze Thread | `H` |
| Inbox: Send Agent Proposal | `A` |
| Inbox: Close Thread | `Esc` (clears the selection first) |
| Inbox: Search | `/` |
| Inbox: Show Shortcuts | `?` |

These are bare keys, so they work only on the Inbox page and are suppressed while
you type in the reply box or any other input. See
[the Inbox guide](/guides/user/inbox/#keyboard-shortcuts).

## Customization

**Settings → Keybindings** has a field for each action. Type one or more shortcuts separated by commas and press **Enter** or leave the field to save. A shortcut Kanna cannot read is refused with an error.

Binding syntax: `cmd+k`, `ctrl+shift+p`, `g s`. Supported modifiers: `cmd`/`meta`, `ctrl`/`control`, `alt`/`option`, `shift`.

A space makes a sequence: for `g s`, press `g`, then `s` within one second. A sequence of bare keys never fires while you type in the composer, a terminal or any other input, and its first key still reaches the page. **Jump To Stacks** opens the Projects directory in the focused pane, clears its search and moves focus to the **Stacks** heading.

Kanna does not warn when two actions share a shortcut, so check the list before you reuse one.

## Reset

An action you changed shows **Restore:** and its default shortcut; click it to go back.
