import { describe, expect, test } from "vite-plus/test"
import { FULL_ACCESS_HARNESS, WORKSPACE_HARNESS, type HarnessProfile } from "#shared/harness-profile.ts"
import { draftFromHarness, harnessFromDraft } from "#client/lib/harnessDraft.ts"

const EDITED: HarnessProfile = {
  boundary: "workspace",
  network: "allowlist",
  allowedDomains: ["github.com", "*.npmjs.org"],
  sections: { genui: false, mermaid: true, workflow: false },
  identity: "general",
  defaults: { claude: { model: "claude-sonnet-5-5", effort: "low" }, codex: { effort: "high" } },
  unattendedTimeBudgetMinutes: 45,
}

describe("harness draft", () => {
  test("a profile survives editing and saving untouched", () => {
    expect(harnessFromDraft(draftFromHarness(EDITED))).toEqual({ ok: true, profile: EDITED })
    expect(harnessFromDraft(draftFromHarness(WORKSPACE_HARNESS))).toEqual({ ok: true, profile: WORKSPACE_HARNESS })
  })

  test("domains may be typed one per line or comma separated, in any case", () => {
    const draft = { ...draftFromHarness(FULL_ACCESS_HARNESS), network: "allowlist" as const, domains: "GitHub.com,\n  pypi.org " }

    expect(harnessFromDraft(draft)).toMatchObject({ ok: true, profile: { allowedDomains: ["github.com", "pypi.org"] } })
  })

  test("a value that is not a domain name is refused with a message that names the field", () => {
    const draft = { ...draftFromHarness(FULL_ACCESS_HARNESS), domains: "https://github.com/x" }

    const result = harnessFromDraft(draft)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain("allowedDomains")
  })

  test("a time budget outside the allowed range is refused rather than clamped", () => {
    expect(harnessFromDraft({ ...draftFromHarness(FULL_ACCESS_HARNESS), timeBudget: "0" }).ok).toBe(false)
    expect(harnessFromDraft({ ...draftFromHarness(FULL_ACCESS_HARNESS), timeBudget: "" }).ok).toBe(true)
  })
})
