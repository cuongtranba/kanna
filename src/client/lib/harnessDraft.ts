import {
  HARNESS_DEFAULT_PROVIDERS,
  type HarnessBoundary,
  type HarnessDefaultProvider,
  type HarnessIdentity,
  type HarnessNetwork,
  type HarnessProfile,
  type HarnessSection,
} from "../../shared/harness-profile"
import { harnessProfileSchema } from "../../shared/harness-profile.schema"
import {
  ANTIGRAVITY_REASONING_OPTIONS,
  CLAUDE_REASONING_OPTIONS,
  CODEX_REASONING_OPTIONS,
} from "../../shared/provider-model-types"

export interface HarnessProviderDraft {
  model: string
  effort: string
}

export interface HarnessDraft {
  boundary: HarnessBoundary
  network: HarnessNetwork
  domains: string
  sections: Record<HarnessSection, boolean>
  identity: HarnessIdentity
  providers: Record<HarnessDefaultProvider, HarnessProviderDraft>
  timeBudget: string
}

export const HARNESS_EFFORT_OPTIONS: Readonly<Record<HarnessDefaultProvider, readonly { id: string; label: string }[]>> = {
  claude: CLAUDE_REASONING_OPTIONS,
  codex: CODEX_REASONING_OPTIONS,
  antigravity: ANTIGRAVITY_REASONING_OPTIONS,
}

export function draftFromHarness(profile: HarnessProfile): HarnessDraft {
  const providerDraft = (provider: HarnessDefaultProvider): HarnessProviderDraft => ({
    model: profile.defaults[provider]?.model ?? "",
    effort: profile.defaults[provider]?.effort ?? "",
  })
  return {
    boundary: profile.boundary,
    network: profile.network,
    domains: profile.allowedDomains.join("\n"),
    sections: { ...profile.sections },
    identity: profile.identity,
    providers: {
      claude: providerDraft("claude"),
      codex: providerDraft("codex"),
      antigravity: providerDraft("antigravity"),
    },
    timeBudget: profile.unattendedTimeBudgetMinutes === undefined ? "" : String(profile.unattendedTimeBudgetMinutes),
  }
}

function defaultsOfDraft(draft: HarnessDraft): HarnessProfile["defaults"] {
  const defaults: HarnessProfile["defaults"] = {}
  for (const provider of HARNESS_DEFAULT_PROVIDERS) {
    const model = draft.providers[provider].model.trim()
    const { effort } = draft.providers[provider]
    if (model === "" && effort === "") continue
    defaults[provider] = {
      ...(model === "" ? {} : { model }),
      ...(effort === "" ? {} : { effort }),
    }
  }
  return defaults
}

export type HarnessDraftResult = { ok: true; profile: HarnessProfile } | { ok: false; error: string }

export function harnessFromDraft(draft: HarnessDraft): HarnessDraftResult {
  const budget = draft.timeBudget.trim()
  const parsed = harnessProfileSchema.safeParse({
    boundary: draft.boundary,
    network: draft.network,
    allowedDomains: draft.domains.split(/[\s,]+/).filter((domain) => domain !== ""),
    sections: draft.sections,
    identity: draft.identity,
    defaults: defaultsOfDraft(draft),
    ...(budget === "" ? {} : { unattendedTimeBudgetMinutes: Number(budget) }),
  })
  if (parsed.success) return { ok: true, profile: parsed.data }
  const issue = parsed.error.issues[0]
  const field = issue.path.length > 0 ? `${issue.path.map(String).join(" ")}: ` : ""
  return { ok: false, error: `${field}${issue.message}` }
}

export function loosensBoundary(from: HarnessBoundary, draft: Pick<HarnessDraft, "boundary">): boolean {
  return from === "workspace" && draft.boundary === "full"
}
