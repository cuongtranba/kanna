---
id: c3-116
c3-version: 4
c3-seal: ca9ce4cc6b30d03c00fc956333eb233dca58245f2263ec99267e7e0a8f02e120
title: settings-page
type: component
category: feature
parent: c3-1
goal: 'Expose user settings: provider keys, theme, typography scale, keybindings, chat preferences, notifications.'
uses:
    - ref-local-first-data
    - ref-zustand-store
    - rule-zustand-store
---

# settings-page

## Goal

Expose user settings: provider keys, theme, typography scale, keybindings, chat preferences, notifications.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-1 (client) |
| Parent Goal Slice | "Accept user input: … settings" |
| Category | feature |
| Lifecycle | Mounts as a page tab at /settings/:sectionId |
| Replaceability | Section composition replaceable; settings keys remain stable |

## Purpose

Surfaces user-facing configuration: provider API keys, theme, typography scale, custom keybindings, chat preferences, notification toggles, cloudflare tunnel toggles. Non-goals: server-side preference enforcement, secret storage policy, multi-user identity.

Typography scale is a root-font-size UI zoom: the row writes `typography.scale` into app settings, `TypographyProvider` (`src/client/hooks/useTypography.tsx`) resolves the effective step and writes the CSS custom-property map onto `<html>` through `DomPort`, and `html { font-size: calc(16px * var(--kanna-font-scale, 1)) }` scales every rem-valued token — type, spacing and radius alike. Browser zoom stays available (the viewport sets no `user-scalable=no`), but this row is the only in-app way to enlarge Kanna's text, which gives it accessibility weight rather than polish. Font *family* selection is deliberately not built, but the applier writes a **map** of custom properties rather than one key, so adding a family later is an additive change here and in the stylesheet only.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | App-shell mounted; preferences hydrated | c3-110 |
| Input — app settings store | Theme, notifications, model defaults, supplied by the server | c3-102 |
| Input — primitives | Segmented controls, selects, inputs, dialogs | c3-103 |
| Input — server keybinding projection | Persisted bindings from server | c3-222 |
| Input — cloudflare tunnel settings | Toggles + setter | c3-223 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | User configures Kanna without leaving the app | c3-1 |
| Primary path | Edit field → store/setter → optimistic update + server command | c3-208 |
| Alternate — provider keys | Saved to local config (via server) only | ref-local-first-data |
| Alternate — keybinding edit | Rows are grouped by KEYBINDING\_GROUPS plus the settings-section and plugin-page commands; edit the comma-separated chords in a text input (empty means no shortcut), see which other action shares a chord → emit settings.writeKeybindings | c3-222 |
| Failure — save reject | Revert optimistic change; show banner | c3-116 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-zustand-store | ref | Store-backed preferences with persist | must follow | One preferences store |
| ref-local-first-data | ref | Local-only paths and keys | must follow | No cloud sync |
| rule-zustand-store | rule | Compliance target added by c3x wire; refine what must be reviewed or complied with before handoff. | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| <SettingsPage> route | OUT | Mounts at /settings/:sectionId, one section per concern; /settings redirects to /settings/general | c3-110 | src/client/app/SettingsPage.tsx |
| Setting setters | OUT | Emit typed commands (settings.writeAppSettingsPatch, settings.writeKeybindings, appSettings.setCloudflareTunnel, ...) | c3-208 | src/client/app/useAppGlobalState.ts, src/client/app/KeybindingsSection.tsx |
| Provider key form | IN/OUT | Reads/writes provider config via server | c3-213 | src/client/app/QuickResponseRow.tsx, src/client/app/CustomProvidersSection.tsx |
| Share expiry row | IN/OUT | "Public share links" row: default expiry in hours, wired through settings.writeAppSettingsPatch | c3-228 | src/client/app/GeneralShareRow.tsx |
| Notifications section | IN/OUT | /settings/notifications holds the Chat sounds and Chat sound rows and the Push notifications row for this device, wired through settings.writeAppSettingsPatch and the push commands | c3-228, c3-244 | src/client/app/NotificationSettingsBranch.tsx |
| Typography Scale row | IN/OUT | Five-step UI zoom (sm/md/lg/xl/xxl). Shows the effective step, flags a device override, offers "Use account default". Writes the account default via settings.writeAppSettingsPatch ({ typography: { scale } }) | c3-102 | src/client/app/GeneralAppearanceRows.tsx |
| Plugins section | IN/OUT | Lists installed Claude Code and Codex plugins by source with update availability from c3-237; Refresh sends packages.checkUpdates and a per-plugin button sends packages.update | c3-237 | src/client/components/settings/CliPluginPackagesSection.tsx |
| Run environments section | IN/OUT | Lists environments with their slots, the waiting runs with reason and quota per provider from the runs and run-quotas topics; the page of one environment writes slots, kept slots, provider limits, warm processes, variables and folder policy; a saved secret is never shown | c3-251 | src/client/app/run-environments/RunEnvironmentsSection.tsx |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Lost preferences on schema bump | Persist field rename | Settings reset after upgrade | Add migrate in src/client/stores/ + bun run check |
| Blank settings route with a green suite | Every test mounts the page by hand; none renders the real router | Blank white page at /settings only in the real app | src/client/app/SettingsPage.route.test.tsx must mount MemoryRouter + the real outlet context |
| Typography scale stops reaching the document | Applier, DomPort method, or --kanna-font-scale rule removed | UI type size stops responding to the setting | bun run test src/client/hooks/useTypography.test.tsx + src/server/design/typography-css.test.ts |
| Font-size flash on load | Pre-paint snippet in index.html drifts from the pure resolver | Whole layout reflows after hydration | src/server/design/prePaint.test.ts pins the shipped index.html snippet to resolveTypographyVars/resolveEffectiveScaleStep across the input matrix |
| Arbitrary-px text creeps back | New text-[Npx] utility added under src/client | Type stops scaling on that element only | rules/no-arbitrary-px-text*.yml (bun run lint:usestate) + the CAP-0 ratchet in src/server/design/px-text-ratchet.test.ts |
| Secret leakage | Provider key shown in DOM | Manual inspect of input element | bun run check + grep src/client/app/QuickResponseRow.tsx and src/client/app/CustomProvidersSection.tsx for plain logs |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/client/app/SettingsPage.tsx | c3-116 Contract | Section ordering | src/client/app/SettingsPage.tsx |
