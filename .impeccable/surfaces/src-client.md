---
version: 1
slug: "src-client"
primary_target: "src/client"
related_targets: []
---

Scope: the whole Kanna client (chat surface, boards, settings). Visitor mode: Operate.

Audience: solo developers watching two or three agents across projects for hours, at a desk, on a real monitor. Task: tell at a glance what each session is doing, steer any of them, trust the transcript. Constraint: density in the transcript is not negotiable; the gates in CLAUDE.md (design gate, tone-pairings contrast test, ast-grep, arch budget) and the first-load budget in DESIGN.md all bind.

## Direction contract

THESIS: Kanna is one quiet white sheet on a pale shell, and the transcript is the document on it. It refuses the card-grid dashboard: a box is spent only where the reader has to act.

OWN-WORLD: White surfaces, near-grey neutrals and one rose accent, all tokens in src/index.css. The system sans for work, Georgia for page titles. State is mark-form (doubled, based, struck, half) or icon shape rather than hue. Verbatim material is the single exception and keeps diff colour.

STORY: The developer reads the rail, sees which session is live from its icon alone, opens it, and reads the transcript as a document.

FIRST VIEWPORT: Left rail with the wordmark, New session, Search, Home, Inbox, Projects and Automations, then the sessions. The framed content card beside it: tab strip, breadcrumb header with the session's state and reduction sigil, one centred transcript column, the composer at its foot. The inspector opens on the right.

FORM: The approved workspace prototype (Kanna-Next-Reference.html); src/index.css takes its light palette value for value. The state marks and the reduction sigil come from the earlier Plate and Reduction direction, seed key 01ce4315.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
