---
name: Kanna
description: A calm, editorial web UI for the Claude Code & Codex CLIs.
colors:
  paper: "#ffffff"
  ink: "#28262d"
  primary-fill: "#28262c"
  margin-gray: "#5b5761"
  shell: "#f6f5f6"
  surface-secondary: "#f6f5f7"
  hover: "#eceaed"
  selected: "#e9e7eb"
  soft-edge: "#ebe9ec"
  field-edge: "#dedce1"
  bubble: "#f5f4f6"
  brand: "#ba4064"
  kanna-coral: "oklch(71.2% 0.194 13.428)"
  destructive-text: "oklch(56% 0.18 13)"
  destructive-filled: "oklch(48% 0.16 13)"
  destructive-filled-foreground: "oklch(98% 0.005 13)"
  verified-sage: "oklch(68% 0.15 155)"
  editor-amber: "oklch(76% 0.14 78)"
  reference-blue: "oklch(66% 0.13 235)"
typography:
  wordmark:
    fontFamily: "Bricolage Grotesque Variable, Bricolage Grotesque, sans-serif"
    fontWeight: 800
  page-title:
    fontFamily: "Georgia, serif"
    fontSize: "2.4375rem"
    fontWeight: 400
    lineHeight: 1.17
    letterSpacing: "-1.7px"
  section-title:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif"
    fontSize: "1.3125rem"
    fontWeight: 600
    lineHeight: 1.45
    letterSpacing: "-0.65px"
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.45
  meta:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif"
    fontSize: "0.75rem"
  mono:
    fontFamily: "Roboto Mono, monospace"
    fontSize: "0.8125rem"
    lineHeight: 1.5
    fontFeature: "tnum"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  icon-button: "7px"
  control: "9px"
  code: "12px"
  box: "14px"
  frame: "17px"
  dialog: "18px"
  composer: "20px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  "2xl": "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary-fill}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "8px 10px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 10px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 10px"
  button-destructive:
    backgroundColor: "{colors.destructive-filled}"
    textColor: "{colors.destructive-filled-foreground}"
    rounded: "{rounded.control}"
    padding: "8px 10px"
  box-surface:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.box}"
  input-field:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "11px"
  dialog-surface:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.dialog}"
    padding: "18px"
---

# Design System: Kanna

## 1. Overview

**Creative North Star: "The Editorial Workspace"**

Kanna reads like a well-edited document, not a dashboard. The system stays quiet so that long agent sessions remain legible at 11pm on a 27-inch monitor without wearing the user down. Density is paid for in rhythm, not in chrome: hierarchy emerges from typographic weight and generous spacing, never from gradients, glow, or decorative borders. The system rejects the four anti-references in PRODUCT.md: generic AI-SaaS gradient chrome, marketing-heavy cream landing pages, neon terminal cyberpunk, and cluttered devtool dashboards.

The workspace is one white sheet on a pale shell. The navigation rail sits on the shell; the content card is white, framed by one hairline and a faint shadow.

Color is restrained by default. One rose family carries identity: Kanna Coral for the mark and Brand for focus. Three semantic accents (sage, amber, blue) carry success/warning/info — never decorative. State is always paired with a label or icon shape; color alone never communicates.

**Key Characteristics:**

- White surfaces and near-grey neutrals in light mode; warm rose-tinted neutrals (hue 13°) in dark mode.
- One rose accent, used rarely and on purpose.
- Type: the system sans for everything the user reads and presses; Georgia for page titles; Bricolage Grotesque for the wordmark only; mono for code, IDs, and tabular data.
- Flat inside a surface. Shadows belong to the frame, the composer, cards and floating layers.
- Tabular numerics on every duration, count, age, or pid. No reflow under live tickers.

## 2. Colors

`src/index.css` owns every value. Light neutrals are hex, taken value for value from the approved workspace prototype; dark neutrals are OKLCH at hue 13°. This file names the tokens a change has to choose between.

### Neutral

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--background`, `--card` | `#ffffff` | `oklch(20% 0.01 13)`, `oklch(23% 0.01 13)` | page and raised surface; one step apart in dark mode only |
| `--popover` | `#ffffff` | `oklch(20% 0.01 13)` | menus and popovers |
| `--shell` | `#f6f5f6` | `oklch(16.5% 0.008 13)` | behind the rail and the tab strip |
| `--foreground` | `#28262d` | `oklch(98% 0.003 13)` | text |
| `--muted-foreground` | `#5b5761` | `oklch(72% 0.012 13)` | secondary text; 7:1 on the page in both themes |
| `--row-meta` | `#736f79` | same as `--muted-foreground` | the meta line of a row; 4.5:1 |
| `--primary` / `--primary-hover` | `#28262c` / `#444149` | `oklch(98% 0.003 13)` / `oklch(88% 0.005 13)` | the filled button: dark in light mode, pale in dark mode |
| `--secondary`, `--muted`, `--chip` | `#f6f5f7`, `#f1f0f2`, `#f1f0f2` | `oklch(26% …)`, `oklch(25% …)`, `oklch(26% …)` | quiet fills |
| `--hover` / `--row-hover` | `#eceaed` / `#faf9fa` | `oklch(26% 0.01 13)` / `oklch(23% 0.01 13)` | hovered control / hovered list row |
| `--selected` | `#e9e7eb` | `oklch(28% 0.01 13)` | the current rail row or chip |
| `--bubble` | `#f5f4f6` | `oklch(25% 0.01 13)` | the user's prompt |
| `--border`, `--card-border`, `--input` | `#ebe9ec`, `#e5e2e7`, `#dedce1` | `oklch(29% …)`, `oklch(29% …)`, `oklch(26% …)` | dividers, boxes, fields; always 1px |
| `--muted-icon` | `oklch(82% 0.008 13)` | `oklch(55% 0.01 13)` | informational icons, not actionable ones |
| `--backdrop` / `--scrim` | translucent ink | translucent ink | dim layer behind dialogs / behind the navigation drawer |

Raw black overlays are prohibited; use `--backdrop` or `--scrim`.

### Rose

- **Kanna Coral** (`--logo`, `oklch(71.2% 0.194 13.428)`; `--destructive` is the same value): the brand mark, links in the transcript, and the marks of something live or new (the running turn in the session sigil, a new session's rail and composer sweep). As `--destructive` it tints error surfaces at low alpha. It is too light for text: 2.86:1 on the light page.

- **Brand** (`--brand`, `#ba4064` light / `oklch(72% 0.15 5)` dark): the focus outline, and the keyboard mark in Search. 5.2:1 on the light page. `--ring` equals it in light mode and is a pale neutral in dark mode.

- **Destructive Text** (`oklch(56% 0.18 13)` light / `oklch(78% 0.18 13)` dark): text and icon-only destructive contexts. 5.1:1 on the light page and 4.8:1 on `bg-destructive/10`; 7.6:1 and 4.7:1 in dark mode.

- **Destructive Filled** (`oklch(48% 0.16 13)` light / `oklch(68% 0.16 13)` dark): the filled-action surface, always with `--destructive-filled-foreground`. The `action/destructive-filled` catalog entry machine-checks the pair at WCAG AA in both themes; filled destructive controls never reuse the brighter coral.

### Semantic

- **Verified Sage** (`--success`): success — completed tasks, applied diffs, healthy state. Pair with check shape.
- **Editor Amber** (`--warning`): warning and background work. Never alarms, never congratulates; states *attention available*. Pair with text or icon.
- **Reference Blue** (`--info`): informational — references, neutral notices. Pair with underline or icon.
- **Session status in lists** has its own inks from the prototype: `--status-waiting`, `--status-running`, `--status-done` and `--status-text`.
- **Diffs** use `--diff-del` on `--diff-del-bg` and `--diff-add` on `--diff-add-bg`. **Charts** use `--chart-1..8`, assigned in order and never cycled; a status colour is never a series.

### Semantic Tint Pairings

Text on a tinted surface (`bg-{color}/10`) takes the **`-text`** token, never the raw color or `-foreground`. In dark mode raw `--success` reaches only 4.46:1 on `bg-success/10` over a card, and `--warning-foreground` on `bg-warning/10` only 1.9:1.

The complete catalog lives in `src/shared/design/tone-pairings.ts` (`TONE_PAIRINGS`, `STATUS_PILL_CLASS`). Every entry is machine-checked in `src/server/design/tone-pairings.test.ts` — WCAG AA (4.5:1) in both themes, compositing `bg-{color}/{alpha}` over the real base surface.

**The catalog measures what is drawn.** Status is a mark on a plain surface, so its entries (`mark/*`, `ink/*`, `meta/*`) sit at `alpha: 1` over the real surface. When a pairing's last consumer is deleted, the pairing goes with it.

**`STATUS_PILL_CLASS` is `Record<"outdated" | "partial" | "unknown", string>`** — update availability in Settings (packages, and beacons with `outdated`) is the one context that still wants a tinted pill, because it is not a run state and Settings is low-density. The narrow type means `up_to_date` (which draws nothing) cannot be indexed.

### The Ink Rule

**A raw semantic token is a background. It is never ink.**

`--warning`, `--info`, and `--success` are chosen to be legible as fills. As text they fail WCAG AA, which is what the `-text` variants are for. `bg-warning` on a dot is correct; `text-warning` on a label is a bug.

Enforced by `src/server/design/raw-ink-guard.test.ts`, which scans `src/client` + `src/shared` and fails on any raw `text-warning`, `text-info` or `text-success`. It has no exemption list. It does not cover `text-destructive`; use `text-destructive-text` there by hand.

**The diff body is no exception:** `FileContentView` paints removed and added lines with `text-diff-del` on `bg-diff-del-bg` and `text-diff-add` on `bg-diff-add-bg`, never raw `text-success`. Those pairs clear 4.5:1 in both themes (light 6.2:1 and 5.4:1, dark 7.3:1 and 7.8:1). The +/− tallies use the same two text tokens.

**Contrast gate (enforced, two layers):**
1. `bun run lint:usestate` (ast-grep, `rules/no-inline-tint-pairing.yml`): bans inline `text-{color}[-foreground]` + `bg-{color}/` class pairs in `src/client/**`. Use `STATUS_PILL_CLASS[status]` from the catalog instead.
2. `bun run test src/server/design/tone-pairings.test.ts`: asserts ≥4.5:1 for every `TONE_PAIRINGS` entry × {light, dark}.

Adding a new semantic tint context requires: (a) adding an entry to `TONE_PAIRINGS`, (b) choosing `-text` tokens whose contrast the test confirms, (c) adding a corresponding `STATUS_PILL_CLASS` key if it is a status pill.

A row or button that shows a session status and fills with `hover:bg-hover` also takes `hover:status-on-hover`: the resting status colours fall below 4.5:1 on that fill in light mode, and the utility darkens them only while the row is hovered.

### Named Rules

**The Token Rule.** A neutral is a token, never a value typed at a call site: no `#000`, no `#fff`, no hex, in component code. In dark mode every neutral carries chroma toward hue 13°.

**The One-Voice Rule.** The rose family (Coral and Brand) is the only brand color and is used on ≤10% of any given screen. Its rarity is the point. Decorative use prohibited.

**The Color-Plus Rule.** Color alone never carries meaning. Status, errors, and live states always pair color with shape (icon), text, or weight, so the interface remains legible to users with reduced color vision and to anyone glancing past a screen.

**The Shape-First Rule.** Stronger than Color-Plus, and it supersedes it wherever state is shown: the *shape* carries the state and colour is only permitted to agree. A status whose tones differ solely in hue is a bug even when a label sits beside it — see the four marks under Status Indicators. This is why two live states may legitimately share an ink: the marks already separate them.

## 3. Typography

**Body font:** the platform's own sans (`--kanna-font-body`: `-apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif`). It sets chat content, the rail, dialogs, settings, every label that is not code. `src/index.css` still declares a self-hosted "Body" face from `/fonts/body-*.woff2`, but no rule uses it.

**Title font:** Georgia (`--kanna-font-display`, `font-display`). Used only for the home greeting and page titles.

**Wordmark font:** Bricolage Grotesque Variable at 800 (`.font-logo`). Used **only** for the Kanna wordmark.

**Mono font:** `code` and `pre` ask for Roboto Mono (`--kanna-font-mono`); the `font-mono` utility is Tailwind's system mono stack. Kanna ships no mono webfont, so what paints is the reader's installed mono. Used for code, command names, ids, and columns of figures.

### Hierarchy

Sizes come from the named `--text-N` steps in `src/index.css`, which are rem so the typography scale in Settings moves them all. `src/client/app/PageHeader.tsx` owns the page-level classes; reuse them.

- **Greeting** (Georgia, 400, `--text-hello`: `clamp(2.125rem, 3.2vw, 3.0625rem)`): the home page only.
- **Page title** (`PAGE_TITLE_CLASS`: Georgia, 400, 39px, 33px when narrow, line-height 1.17).
- **Entity title** (`PAGE_ENTITY_TITLE_CLASS`: 600, 29px, line-height 1.35): one project.
- **Section and dialog title** (600, 21px, line-height 1.45). Sentence case, no icon prefix on dialog titles.
- **User prompt** (400, 16px, line-height 1.65).
- **Body** (`text-sm`, 14px): controls, rows, descriptive text.
- **Meta** (`text-13`): the second line of a row, captions, rail headings (550).
- **Label** (`text-xs`, 12px): timestamps, tags, badges. The smallest size allowed.

### Named Rules

**The No-All-Caps Rule.** Headers and labels are sentence case. ALL CAPS is reserved for emergencies the system does not have.

**The Tabular-Nums Rule.** Any duration, count, age, pid, or time-to-x ticker uses `font-variant-numeric: tabular-nums`. Reflow under live tickers is a regression.

**The Mobile-Input-16 Rule.** Inputs, textareas, selects and the composer use `font-size: 16px` minimum on touch screens to prevent iOS zoom-on-focus. Carried at the global stylesheet level by an unlayered `@media (pointer: coarse)` rule, so a `text-sm` utility cannot undercut it; do not override. Because of this floor the viewport never locks zoom: pinch zoom stays available.

## 4. Elevation

Content is flat. Inside a surface, depth comes from spacing, a 1px border and a tonal fill. A shadow marks a surface that sits above another, and there are five, each a token in `src/index.css`:

| Utility | Used by |
| --- | --- |
| `shadow-frame` | the content card on the shell (`SHELL_CONTENT_CARD_CLASS`) |
| `shadow-compose` | the composer |
| `shadow-card`, `shadow-card-hover` | project cards, at rest and hovered |
| `shadow-dialog` | dialogs, popovers, context menus |

- **Dialog backdrop**: the dimming layer (`--backdrop`). The three reference dialogs Kanna draws (Search, Display options, New project) pass `backdropBlur="dim-layer"` to `DialogContent`; in light mode their dim layer carries `backdrop-filter: blur(4px)`, exactly the reference `dialog::backdrop`. Every other dialog, and every dialog in dark mode, which has no reference, blurs the app shell behind the modal 4px with `filter` instead (`.kanna-dialog-overlay` and `.kanna-behind-modal` in `src/index.css`). Stacked dialogs blur the page once: the bottom dim layer or the shell filter, never both.
- **Notification**: always two parts, the in-app one (Notice, toast, notification center) and the device one (web push), with one set of words and rules in `src/shared/notifications.ts`. A change to one says what happens in both.
- **Notice**: the one way Kanna tells the user something (`Notice` in `components/ui/notice.tsx`). A state mark, a title, a meta line and actions, in three placements: a `row` in the notification center, a `toast`, and an `inline` block on `--field` for the page it concerns. The tone is a `StatusTone`, so shape and a word carry the state. Never draw a tinted error box, a banner or an alert dialog for a message.
- **Toaster**: top right at every width, under the header beside the notification center, newest first, `--popover` with `shadow-dialog`. The newest three show and the rest are counted; a calm toast leaves after six seconds and one that needs you or failed stays until dismissed. A toast arrives by moving, never by fading.
- **Notification center**: the header bell opens a titled modal popover that lists every notice, what needs you first, with an All and a Needs you filter. The count sits beside the bell in a pill, never over the icon, and the bell is only a bell when nothing is waiting; while something is, it fills amber and rings.
- Selects, the typeahead menu, the tab switcher and a few small previews still carry Tailwind's stock `shadow-sm/md/lg`. Do not add more.

### Named Rules

**The Flat-Content Rule.** A row, a message or a settings group has no shadow. Take one of the five tokens for a surface that floats; never write a shadow value.

**The No-Glassmorphism Rule.** A panel, menu or dialog is solid. The light dialog dim layer is the one sanctioned `backdrop-filter`, because the reference is exactly that blur.

## 5. Components

### Radii

| Radius | Used for |
| --- | --- |
| 7px | small icon buttons, disclosures |
| 9px | buttons, fields, rail rows |
| 12px | code blocks |
| 14px | boxes, action cards, popovers, menus |
| 17px | the content card, project cards, the user's bubble |
| 18px | dialogs |
| 20px | the composer |

`rounded-sm/md/lg` (4, 6 and 8px) remain on boards, settings cards and selects.

### Buttons

`components/ui/button.tsx` owns the variants.

- **Shape:** 9px corners, 36px tall by default, at least 44px tall below the `md` breakpoint. The composer's round send button is the exception.
- **Primary** (`default`): `--primary` fill, hover steps to `--primary-hover`.
- **Secondary:** transparent with a 1px `--border`. **Outline** is the same on a card fill with an `--input` border.
- **Ghost:** transparent. Used inside dense lists where another edge would be noise.
- **Destructive:** `bg-destructive-filled` with its paired foreground. Reserved for stop, delete, force-kill. Pairs with confirm-step inline; never opens a modal-on-modal.
- **Hover / Focus / Active:** secondary, outline and ghost fill with `--hover`. Focus is a 2px Brand outline on `:focus-visible`. A pressed button scales to 0.955, except under `prefers-reduced-motion`.
- **Pending:** `pending` disables the button and shows a spinner; an icon button swaps its icon for it.

### Inputs / Fields

- **Style:** `--background` fill, 1px `--input` border, 9px corners, 11px padding.
- **Focus:** a text field (`Input`) shows the platform focus ring, `outline: -webkit-focus-ring-color auto 1px`, as the reference prototype does for its inputs; the ring follows the 9px radius. `Textarea` takes the 2px Brand outline, and `SelectTrigger` a 2px `--ring` ring with a 2px offset.
- **Mobile:** font-size 16px enforced globally to prevent iOS zoom.

### Cards / Surfaces

- **Box** (`PAGE_BOX_CLASS`): 14px corners, 1px `--card-border`, no shadow. The default grouping on a page.
- **Project card:** 17px corners, `--card-border`, `shadow-card`.
- **Error block:** 14px corners, `border-destructive/20` on `bg-destructive/10`, `text-destructive-text`.
- `components/ui/card.tsx` sets only the fill and text color; the caller gives it an edge.

### Dialogs / Popovers / Sheets

- **Surface:** a dialog is `--card` with 18px corners, 18px padding and `shadow-dialog`; a popover is `--popover` with 14px corners and 12px padding.
- **Width:** `size` is `sm` 384px, `md` 520px (default) or `lg` 600px, always at least 17px clear of each window edge. The file preview (`FilePreviewSheet`) is the one viewer: from `md` it is up to 1100px wide and 92dvh tall, with the same 17px clearance, and its body fills the space between the title and the actions.
- **Title:** 21px, sentence case, no icon prefix.
- **Backdrop:** see **Elevation**.
- **Open animation:** none. A dialog and its dim layer appear at rest in one frame, as the reference prototype's `<dialog>` does. Closing keeps a short exit (scale to 0.98 with a fade, backdrop fade), disabled under `prefers-reduced-motion`.
- **Mobile:** a dialog keeps its centered shape. Only the file preview (`FilePreviewSheet`) fills the screen below `md`, and it closes by dragging its handle down.
- **Focus return:** closing a dialog returns focus to the control that opened it: the one focused, or the one tapped or clicked when the browser kept focus elsewhere (a pointer press that ends without a click, or is cancelled, never counts). When that control is gone, hidden, disabled or inert, for example after the window narrowed, focus goes to the one visible control that carries the same `data-focus-identity` (`FOCUS_IDENTITY_ATTRIBUTE`; none when two carry it, and a control's name alone never qualifies, so a same-name control of another session or project is never picked), then to the drawer opener if the control sat in, or now sits in, the closed navigation drawer; otherwise Radix's own fallback applies. A dialog that remounts while open keeps its opener only when both instances pass the same `focusIdentity`; a dialog closed and reopened before its close lands keeps its opener and does not move focus behind itself. The caller's `onCloseAutoFocus` always runs first; if it calls `preventDefault`, the dialog leaves focus to it.
- **Result lists in dialogs:** the option Enter opens is always both announced (`aria-selected`, `aria-activedescendant`) and marked, the first one included, so the keyboard target is never invisible. In Search the mark is a 2px Brand bar, 16px tall, at the row's start (at least 3:1 against the panel), not a fill: the reference search draws its first result unhighlighted, and a bar keeps the list close to it while still meeting WCAG 2.4.7; this is a deliberate accessibility deviation. Typing a new query moves the mark back to the first option. Hover fills the row with Hover and moves the mark.

### Navigation (rail, tab strip, header)

- **Rail** (`KannaSidebar`): `--shell` background, 13px headings, 9px-cornered rows at least 37px tall (`rail/railButton.ts`). A session row is one line: a 16px state icon (pinned, running, waiting, done), the title, then badges. The icon changes shape with the state; the elapsed time is in its tooltip.
- **Active state:** the row fills with `--selected`, weight steps to 550. No left-border stripe.
- **New session** is the rail's one outlined row (`--card` fill, 1px `--card-border`, weight 550), set apart from the rows under it by a wider gap. It is never a `--primary` fill: on the shell a filled slab outweighs every destination below it.
- **Every destination is a labelled row.** Home, Inbox, Projects and Automations share one shape; a count (Inbox unread) trails the label as a small `--primary` pill and never floats over an icon.
- **List controls share one toolbar** above Settings (`RailToolbar`): the Sessions and By project switch, then Collapse all (By project only) and Select as 28px icon buttons. No control floats above the list.
- **Tab strip** (`PaneTabStrip`): on the shell, one 1px bottom border, `SHELL_TOP_BAND_CLASS` tall.
- **Header** (`WorkspaceHeader`): 58px, no border. A breadcrumb on the left; the page's own controls and the **Notifications** bell on the right, which shows the count of sessions that need you. Tooltips use the project `Tooltip` component, **never** native `title`.
- **Chat header** (`ChatNavbar`): three groups. Where you are: the breadcrumb, then the branch as a quiet mono button (or "Set up Git"). This chat: its state, one outlined **Open** button, the terminal and Inspector toggles, and **More actions**. Everywhere: **New chat** and the bell, behind a 1px divider. A resting chat draws no state at all, neither mark nor word; on a phone that state is its icon alone, with the word kept for screen readers; a state appears only when there is one to report, and the same holds for the **Silenced** note. Rare actions (Public link, Silence notifications, Session activity) live in More actions. Below `@2xl` of header width every tool folds into More actions in one step. The Inspector toggle is the exception: it stays in the header until the viewport is a phone's, because opening the Inspector narrows the chat pane and the control that opened it must still be there to close it.

### Lists (chat transcripts, sidebar, background tasks)

- **Row anatomy:** a directory or settings row is two lines, a 14px primary line and a 13px meta line. Rail rows and tool rows are one line.
- **Hover:** a list row tints to `--row-hover`, a control to `--hover`; no transform, no scale.
- **Selected:** a full-row tonal fill (`--selected`). A 1px left stripe is **prohibited**.
- **A `1fr` track needs `minmax(0, 1fr)`.** It defaults to `min-width: auto` and refuses to shrink under its content, so `text-overflow: ellipsis` never fires and the row overruns its column instead of truncating.
- **A flex row never overlaps.** Every piece of data text in a non-wrapping flex row either yields (`truncate`, `break-all`, `min-w-0 break-words`) or holds (`shrink-0`), and at least one item yields; values that must all stay whole go on a second `flex-wrap` line. Text that breaks anywhere never sits beside a `whitespace-nowrap` phrase: the phrase wins and the text becomes a column one letter wide. `bun run lint:flex-overflow` blocks the build otherwise.

### The transcript

One centered column, at most 750px wide (`TRANSCRIPT_COLUMN_CLASS`), whose edges line up with the composer's. It is sized from the chat pane (`TRANSCRIPT_COLUMN_CONTAINER_CLASS`), and its scroller reserves an equal gutter on both sides, so a visible scrollbar never shifts it. Space separates entries; only an entry the reader has to act on, or a failure, gets a box.

- **The user's prompt is a bubble**, right-aligned, at most 92% of the column, `--bubble` fill, 17px corners. Its author is announced to screen readers and not drawn.
- **The agent's answer is plain text** under the Kanna mark and the agent's name, with no box. A tool row and a collapsed tool group are disclosures with no box: the group is one sentence of what the agent did ("Searched code, read 3 files, ran 1 command", from `toolActionsSummary`). Opened, a group is the one transcript list that is boxed, a 14px hairline frame with a hairline between rows, so many rows read as one activity. A row is a muted verb, the target in the foreground weight, then a muted hint (`toolRowParts`). A target that can be opened is underlined in the chevron colour, not Coral: a file opens for review in the Inspector, a web address opens in a new tab. The rest of the row opens the row.
- **The Inspector starts on Overview**, one scroll of what the session runs with (the former Context section), its MCP servers, its changed files, its running work and its latest output; each heading's **Open** goes to the full section. Reviewing a file replaces the sections with that file under the Inspector's own header, with **Back** to the section it came from, so a review never covers the transcript.
- **The task list is one line until opened** (`TaskListCard`, for Claude's Tasks card and a Codex plan alike): the current step, failures and the done count. Opened, it is at most 16rem tall and scrolls inside itself, starting at the current step, so a long plan never pushes the conversation away.
- **There is no numbered per-entry caption.** A row's own header (a tool row already states its file or command) carries it. `SectionCaption` (`ui/plate.tsx`) is for panel headers; its `fact` is optional because inventing a number would be worse than omitting it.
- **`src/client/app/transcriptSpacing.ts` owns the rhythm.** Each gap is padding under the row above, chosen from the tones of the two rows, from 0 to 28px; the widest is the one before a user prompt. Never add a margin inside a row to space it.
- **A finished turn ends with a ruled label** (`TurnDurationFooter`: a hairline, "Worked for 2m", a hairline).
- **A context boundary is named between two zigzag rules** (`compact_boundary`, `context_cleared`). They stroke at 1px in `--border` and their tile is drawn 1:1 in CSS pixels. Never stretch the tile with `preserveAspectRatio="none"`: that scales the stroke with the box, and at full width a 0.5 stroke falls under one device pixel and vanishes.

### The verbatim exception

The palette above governs the chrome. It does not govern what the agent produced. A diff, a terminal buffer, a stack trace keeps its own truth, and additions and deletions keep their colour because that is how every developer already reads them. A diff line still carries a leading sign and a tinted row, so the pair survives greyscale.

### Status Indicators

State is carried by the **shape of a drawn mark**, not by hue. A dot that changes colour is unreadable in greyscale, at a glance from across the desk, and to a reader with reduced colour vision — the three ways this UI is actually read during a long session.

- **The four marks** (`src/client/lib/stateMark.ts`, rendered by `ui/state-mark.tsx`), each with its own silhouette in a 9×13 field:

  | tone | mark | reads as |
  | --- | --- | --- |
  | active | doubled full-height stroke | running |
  | muted | single stroke on a base rule | done, resting |
  | destructive | stroke struck through | failed |
  | attention | half-height stroke | needs you, skipped, killed |

- **Geometry is data, not drawing.** The strokes live in `stateMarkStrokes` so the four silhouettes cannot drift apart across components. A component that hand-rolls its own path is a mark that will diverge.
- **A mark never ships without its word.** `StateMarkLabel` pairs shape with a label; colour is allowed to agree and never to decide.
- **These marks are static; no pulse, no glow.** They also stand for resting facts such as Online and Enabled, so motion would claim work that is not happening. Where the mark stands for work in progress (a running workflow, cron run, loop worker or beacon update, or an agent reading), pass `working` and it becomes the turning ring. A session's own status is drawn by `SessionStatusGlyph`, below.
- **A session's status icon moves while the session is live** (`SessionStatusGlyph`, the chat and session headers, tabs, the tab switcher, and the sidebar row, through `statusMotionClass`). Starting and running turn the ring; "Needs you" shakes like an alarm; idle and failed are still. A pinned sidebar row shows its pin only while the session is idle, so a pin never hides live work. The Notifications bell fills amber and rings while anything needs you. The word stays beside the icon, or in the hint and accessible name where the icon stands alone (the sidebar row and the session header), so nothing is lost when motion is off. Waiting in line draws a still clock, so it never shares the "Needs you" shape. The pin is an outline when it offers to pin and filled when the session is pinned. A count of zero is not live: pass `live={false}`.
- **A session row and tab badge** (`ui/session-mark.tsx`) shows the Claude process, not the turn: filled (active), half (warming), ring (idle), dashed (cooling down). Its tooltip carries the word.
- **A session's recent turns reduce to one sigil** (`ui/reduction.tsx`, in the chat header while a turn runs, and in Session activity): one tick per turn for the last eight, height from that turn's duration, the running turn doubled and coral. Deterministic and drawn from real turn data — never ornament, and never drawn from anything but measured durations.

### Terminal pane (signature component)

`kanna-terminal` overrides xterm's default background to transparent, inheriting the page background. The PTY content sits in the same tonal field as the chat — the terminal is part of the document, not a separate window. It uses the system mono stack, takes its text and cursor color from `--foreground`, and has no glow.

### Kanna Beacon desktop window (`apps/beacon-desktop`)

A second surface in the same world: one 460×700 window and a tray icon, built from `src/beacon/desktop/view/`. Direction contract in `.impeccable/surfaces/apps-beacon-desktop.md` ("The record").

- **Same marks, its own inks.** `beacon-desktop.css` ships outside the Tailwind build and declares its own four rose-tinted inks (Paper, Ink, Margin, Edge) plus the semantic `-text` tokens it needs. They are not the workspace neutrals above. The window follows the OS light/dark preference, and draws state with `stateMarkStrokes` from `src/client/lib/stateMark.ts`, never its own paths.
- **System type.** The window's language follows the OS and includes Vietnamese, so prose uses the system UI stack (Segoe UI Variable, SF Pro, Noto Sans). Bricolage Grotesque Variable sets only the wordmark. Mono uses Roboto Mono when installed and otherwise the system mono (Cascadia Mono, Consolas, SF Mono).
- **Shape-first, coral reserved.** A non-zero command exit is attention (half mark, warning ink), not failure; coral marks only failure and refusal, a revoked pairing, the unpair action, and the title of the run-without-asking consent, which is a hairline-topped section rather than a box. Save stays disabled until that consent is ticked.
- **The record.** Each row is a fixed tabular time column, then the target (mono, wrapping to two lines so a file name keeps its extension), then verb and outcome. Only rows that arrive after the window opens animate, transform only.
- **Icon.** A beacon mast on a base with signal arcs (`scripts/beacon-desktop-icons.ts` draws every PNG and ICO; the files carry no other provenance). The tray shows the arcs only while connected; resting is the bare mast in grey. Electrobun 2.0.2 has no window-icon option, so the title bar keeps a generic icon.

### Responsive and performance contracts

- **Mobile navigation:** at 800px and narrower the rail is a modal drawer that takes the viewport width less a 56px strip of the page, never under 250px or over 320px (`railDrawerWidth`). It traps focus, isolates the application outlet with `inert`, closes on Escape, and restores focus to the control that opened it.
- **Phone layout (580px and narrower):** six rules, pinned at 360px by `e2e/phone-layout.pw.ts`.
  1. *Name the place once, in full.* The header shows the active destination whole on one line; parent crumbs fold to their icon or drop out first, and the session status folds to its state mark.
  2. *Stack, don't squeeze.* A title wraps to two lines before it truncates. Status, badges and row actions move to a second line or the row's far edge instead of narrowing the title.
  3. *Break at words, scroll what cannot break.* An identifier moves whole to the next line (`wrap-anywhere` or `break-words`, never `break-all`). A table keeps columns at least 160px wide and scrolls sideways; a code block in a message scrolls and reserves room for its copy button. A file opened for review or preview wraps its lines at every width, and a line number stays beside the first row of its line.
  4. *The screen is the page.* Nothing is pinned to the viewport except navigation and the composer; the settings machine footer scrolls with the content.
  5. *Floors.* Text is at least 12px, inputs 16px, touch targets 44px.
  6. *Nothing ends silently.* Cut text carries an ellipsis and the full value is one tap away; a label inside a control never wraps.
- **Mobile settings:** below `md`, settings use a sticky labeled section selector. When the composer itself is narrow, its preference controls fold behind one trigger that shows the provider's icon and the model and opens the **Chat settings** dialog; closing it restores focus to that trigger.
- **Interaction targets:** coarse-pointer controls are at least 44×44 px. Dense desktop icon controls are at least 32×32 px, except the 28 px rail icon buttons and inline text controls. `TOUCH_HIT_AREA` extends a small control to 44 px on a phone without changing its look.
- **Overflow:** scrollable navigation and content expose a native scrollbar or replace overflow with a selector or sheet. Hidden-scrollbar utilities are prohibited.
- **Route boundaries:** non-chat routes and the diff renderer load behind lazy feature boundaries. The first load, the client entry plus every `modulepreload` file in `index.html`, must remain at or below **700,000 gzip bytes**, enforced by `bun run check:bundle` as part of `bun run check`.
- **Source contracts:** `transition-all`, sub-12 px utility type, operational all-caps, hidden-scrollbar utilities, and raw black/white in the shared button and dialog fail `src/server/design/ui-source-contract.test.ts`.

### Motion

Motion in Kanna exists to answer one question — *where did that go?* — and nothing else. It never decorates and never introduces colour, and it signals status only for a live session (see the ambient loops below). A state change that already reads clearly is left alone; stillness is a legitimate design choice and is the correct one for a resting status dot.

**Every animation takes its duration and easing from the token table.** (Color and press transitions on controls use Tailwind's own `duration-*` classes, mostly 150 ms.) The table is defined twice by necessity: as `--motion-*` custom properties in `src/index.css` for CSS rules, and as numbers in `src/client/lib/motion/tokens.ts` because anime.js and Motion take numbers rather than `var()`. `src/server/design/motion-tokens.test.ts` fails when the two disagree in either direction. A literal duration at a call site is drift no reviewer can see, in exactly the way `--shell-top-band` exists to prevent.

| Token | Value | Used for |
| --- | --- | --- |
| `--motion-instant` | 80 ms | Dialog closing |
| `--motion-quick` | 160 ms | Backdrop fade, chevron rotate, drop lines |
| `--motion-row` | 180 ms | Transcript rows, rail rows, settings rows |
| `--motion-carry` | 240 ms | One element being carried somewhere — the title flying to its tab, a growing sigil tick |
| `--motion-panel` | 280 ms | Composer arrival, empty state |
| `--motion-stagger-tight` | 14 ms | Unused; for rows making room |
| `--motion-stagger-row` | 26 ms | Project expand cascade, settings rows |
| `--motion-stagger-loose` | 40 ms | Transcript tool rows |
| `--motion-sequence` | 860 ms | The whole new-session sentence — a SUM, not one tween |

Easings: `--motion-ease-arriving` for anything entering the screen (~90% of all motion) and `--motion-ease-panel` for panels. Springs (the drawer, the settings indicator, a travelling board card) come from `MOTION_SPRING` in the same file. Only the ONE newly-created element of a transition may overshoot — never more than one, or the overshoot reads as bounce rather than birth.

**Named rules.**

- **No beat exceeds 300 ms.** A sequence may total more; one movement may not. Machine-checked.
- **A stagger caps at 8 elements** (`STAGGER_LIMIT`). Element 9 onward shares element 8's delay, so a 200-row list never queues a wave whose tail arrives after the reader has scrolled past it.
- **A reveal that fires on ARRIVAL animates transform only, never opacity.** The user did not ask for it and cannot retry it, so an animation that is throttled, frozen or never runs must cost the movement and not the content. Opacity is legitimate in user-triggered motion — opening a panel, changing a settings section — where the resting state is visible and the gesture repeats. A CSS reveal therefore carries no `animation-fill-mode` that could hold content invisible: fill only a transform, or an element whose resting state is invisible (the composer's focus sweep).
- **Reduced motion is one gate, applied once.** The `prefers-reduced-motion` block in `src/index.css` covers CSS only; it cannot reach a library that writes `element.style` frame by frame. `<MotionConfig reducedMotion="user">` at the App root covers every Motion component, and `prefersReducedMotion()` (`src/client/lib/motion`) gates each anime.js timeline. Jump to the END state — never skip the animation, which leaves whatever initial styles it wrote.
- **Only `opacity`, `transform` and `filter` are animated**, which restates the layout-property ban below with teeth: nothing inside the transcript may animate a measured height, because `LegendList`'s `maintainVisibleContentPosition` corrects scroll whenever one changes and would fight it every frame.
- **Three ambient loops are sanctioned: a heartbeat, a turning ring and an alarm.** The `Background tasks` header beats its `Activity` glyph (`--animate-kanna-heartbeat`, `motion-safe:` only) because that panel exists *only* while work is running off-turn — the beat says the process is alive when nothing else in the row moves. It is a lub-dub with a full second of rest, not a sinusoid: the rest is what separates it from the throbbing dot the Don'ts ban. Scale only, so the header never reflows. The glyph takes `text-warning-text` — the ink form, never raw `text-warning` — so it reads as the same amber as the dot beside the running count rather than as a second, unrelated signal. The alarm (`--animate-kanna-attention`, `motion-safe:` only) marks a session that needs you and the Notifications bell while anything does: the glyph swells and shakes for half of a 1.4 s cycle, then rests. It is meant to make the reader act now, so nothing that can wait may use it. The ring (`--animate-kanna-working`, one linear turn every 1.2 s, `motion-safe:` only) marks a session that is starting or running, so a list shows at a glance which rows are working. For a session, `statusMotionClass` chooses between the ring and the alarm, never a call site. The same ring turns on the running step of a task list (`TaskListCard`) only while the chat is working or its loop is armed; a step left in progress after the turn ends stays still. This does not license a fourth; every other status that a label already carries stays still.
- **Live values swap text; they never animate.** A running duration, a token pill, a board column count. They are already `tabular-nums`, so the container cannot reflow.
- **A tracked finger gets no easing.** While a gesture is in progress the surface follows the finger 1:1; easing describes what happens *after* release, and applying it mid-gesture makes the surface lag the thumb holding it. The mobile drawer is the case: `sidebarDragProgress` draws it, `evaluateSidebarSwipe` still decides the outcome, and the thresholds a user has already learned are never changed by the fact that the gesture now has frames.
- **Anything appended outside React removes itself on every path.** The new-session title carry clones a title into `document.body` to fly it; a clone that outlives its animation is duplicated text floating over the app with nothing to dismiss it. Bound the life with a timeout that does not depend on the animation completing, and never build a selector by interpolating a runtime value.

## 6. Do's and Don'ts

### Do:

- **Do** take every color from a token. A hex, `#fff` or `#000` in a component is a bug.
- **Do** carry the One-Voice Rule: the rose family on ≤10% of any screen.
- **Do** pair color with shape, label, or weight on every state indicator. Color alone never communicates.
- **Do** use `tabular-nums` for every duration, age, count, pid, or live ticker. Reflow under a ticker is a regression.
- **Do** keep dialogs flat: no entry animation, a solid panel with no backdrop-filter (only the light dim layer of a reference dialog blurs, per the reference), no nested modals; inline confirm flows for destructive actions.
- **Do** write keyboard shortcuts on every action. Every keyboard action also has a clear mouse target. No dead-ends in either direction.
- **Do** use the project `Tooltip` component. Native `title` attributes are prohibited as a hover-explanation surface.
- **Do** target body text contrast ≥ 7:1 (AAA) where the design allows; never below AA (4.5:1).

### Don't:

- **Don't** use purple-blue gradients, glassmorphism cards, or glow accents.
- **Don't** ship marketing-cream backgrounds, oversized illustrations, or hero-feature-card grids.
- **Don't** put saturated green or cyan on a black background.
- **Don't** stack panels at Datadog/Grafana density.
- **Don't** use `border-left` greater than 1px as a colored stripe to indicate state. Use a leading dot, full-row tint, or weight change instead.
- **Don't** clip text inside a gradient (`background-clip: text` with a gradient). Use a solid color; emphasis via weight or size.
- **Don't** animate layout properties (`width`, `height`, `top`, `left`, `padding`). Animate `opacity`, `transform` and `filter` only.
- **Don't** pulse status dots. A pulsing dot reads as anxiety; the warm coral is alarming enough on its own when it appears. This holds in the sidebar too, where a "halo behind the live dot" is a recurring proposal — a chat's liveness is already carried by its turning ring, its tooltip and the transcript beside it.
- **Don't** type an animation's duration or easing curve at a call site. Read the `--motion-*` token, or add one; see **Motion** above.
- **Don't** use `outline: none` on focusable elements without a clear replacement focus indicator.
