---
id: c3-103
c3-version: 4
c3-seal: fece735c0aef5bb9d0744e41c4ffab086d8c28201317bece7fc2e5716e8314ba
title: ui-primitives
type: component
category: foundation
parent: c3-1
goal: 'Ship the low-level, brand-aligned UI primitives (Radix + shadcn derivatives: button, dialog, popover, scroll-area, tooltip, select, kbd, ...).'
uses:
    - ref-strong-typing
    - rule-strong-typing
---

# ui-primitives

## Goal

Ship the low-level, brand-aligned UI primitives (Radix + shadcn derivatives: button, dialog, popover, scroll-area, tooltip, select, kbd, ...).

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-1 (client) |
| Parent Goal Slice | "Render the chat experience" — primitives keep interaction quality consistent across surfaces |
| Category | foundation |
| Lifecycle | React components, tree-shaken at build time; imported per consumer |
| Replaceability | Replaceable per-primitive provided shadcn/Radix prop contract is preserved |

## Purpose

Hosts every shared UI primitive consumed by feature components: buttons, dialogs, popovers, tooltips, selects, scroll areas, kbd. Pure presentational components forwarding typed props to Radix. Non-goals: feature logic, data fetching, app-level state.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Tailwind theme + shadcn tokens loaded | c3-103 |
| Input — Radix slot APIs | Underlying behavior comes from Radix UI | c3-103 |
| Internal state | app-dialog, context-menu and searchable-select keep local state; the rest are controlled or uncontrolled per Radix conventions | c3-103 |
| Initialization | Tree-shaken; imports happen lazily per consumer | c3-103 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Visual + interaction consistency across chat, sidebar, settings, terminal | c3-1 |
| Primary path | Feature imports primitive → composes with feature-specific markup | c3-103 |
| Alternate — class merge | cn() helper merges Tailwind classes deterministically | c3-103 |
| Failure — accessibility regression | aria-* attributes lost during refactor | c3-103 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-strong-typing | ref | Typed forwardRef + Props discriminated unions | must follow | No any for HTML attribute spreading |
| rule-strong-typing | rule | Compliance target added by c3x wire; refine what must be reviewed or complied with before handoff. | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| <Button> and friends | OUT | Typed forwardRef components with shadcn variants | c3-110 | src/client/components/ui |
| cn(...classes) helper | OUT | Tailwind class merger | c3-110 | src/client/lib/utils.ts |
| Variant props | OUT | Discriminated variant + size unions | c3-115 | src/client/components/ui |
| <Notice> and <Toaster> | OUT | Notice is the one way to tell the user something: a state mark, a title, a meta line and actions, placed as a row, a toast or an inline block, with the tone taken from StatusTone. Toaster draws noticeToastStore: the newest three, a count of the rest, six seconds for a calm toast, and no timeout for one that needs you or failed | c3-110 | src/client/components/ui/notice.tsx |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Accessibility regression | Slot/asChild rewiring | aXe audit fails or focus traps break | Keyboard nav smoke + bun run check on src/client/components/ui/ |
| Theme drift | Tailwind token rename without sweep | Visual diff in Storybook-style smoke | bun run check + screenshot diff against src/client/components/ui/ |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/client/components/ui/**/*.tsx | c3-103 Contract | New primitives may be added; existing surface stable | src/client/components/ui |
