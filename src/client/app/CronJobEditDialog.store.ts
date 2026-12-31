import { createScopedStore } from "#client/lib/createScopedStore.tsx"
import { cronJobRunProvider, type CronJobPatch, type CronJobSnapshot, type CronMode } from "#shared/cron/types.ts"
import {
  normalizeClaudePreference,
  normalizeCodexPreference,
} from "#shared/settings/provider-defaults.ts"
import {
  resolvePreferredModel,
  splitClaudeApiModelId,
  type AntigravityModelOptions,
  type ChatProviderPreferences,
  type ClaudeModelOptions,
  type CodexModelOptions,
  type CustomModelEntry,
  type OpenRouterModelOptions,
  type ProviderCatalogEntry,
} from "#shared/types.ts"
import type { ModelOptionChange } from "#client/components/chat-ui/ChatPreferenceControls.tsx"
import { boundViolation } from "#shared/numeric.ts"
import { TIME_BUDGET_MINUTES_BOUND } from "#shared/run-time.ts"

export type CronModelDraft =
  | { provider: "claude"; model: string; modelOptions: ClaudeModelOptions }
  | { provider: "codex"; model: string; modelOptions: CodexModelOptions }
  | { provider: "antigravity"; model: string; modelOptions: AntigravityModelOptions }
  | { provider: "openrouter" | "custom"; model: string; modelOptions: OpenRouterModelOptions }

export interface CronJobEditInit {
  job: CronJobSnapshot
  defaults: ChatProviderPreferences
  customModels: readonly CustomModelEntry[]
  providers: readonly ProviderCatalogEntry[]
}

export interface CronJobEditDraft {
  instruction: string
  scheduleText: string
  mode: CronMode
  timeBudgetText: string
  modelDraft: CronModelDraft
  initialModelDraft: CronModelDraft
  environmentId: string | null
  customModels: readonly CustomModelEntry[]
  setInstruction: (instruction: string) => void
  setScheduleText: (scheduleText: string) => void
  setMode: (mode: CronMode) => void
  setTimeBudgetText: (timeBudgetText: string) => void
  setModel: (model: string) => void
  setEnvironmentId: (environmentId: string) => void
  applyModelOptionChange: (change: ModelOptionChange) => void
}

function initialModelDraft({ job, defaults, providers }: CronJobEditInit): CronModelDraft {
  const provider = cronJobRunProvider(job, null)
  switch (provider) {
    case "claude": {
      const split = job.model === undefined ? null : splitClaudeApiModelId(job.model)
      return {
        provider,
        model: resolvePreferredModel("claude", split?.modelId ?? defaults.claude.model, providers),
        modelOptions: {
          ...defaults.claude.modelOptions,
          ...job.modelOptions?.claude,
          ...(split?.contextWindow === "1m" ? { contextWindow: "1m" } : {}),
        },
      }
    }
    case "codex":
      return {
        provider,
        model: job.model ?? resolvePreferredModel("codex", defaults.codex.model, providers),
        modelOptions: { ...defaults.codex.modelOptions, ...job.modelOptions?.codex },
      }
    case "antigravity":
      return {
        provider,
        model: job.model ?? defaults.antigravity.model,
        modelOptions: { ...defaults.antigravity.modelOptions, ...job.modelOptions?.antigravity },
      }
    case "openrouter":
    case "custom":
      return {
        provider,
        model: job.model ?? defaults[provider].model,
        modelOptions: {},
      }
  }
}

function withModel(draft: CronModelDraft, model: string, customModels: readonly CustomModelEntry[]): CronModelDraft {
  if (draft.provider === "claude") {
    const normalized = normalizeClaudePreference({ model, modelOptions: draft.modelOptions }, customModels)
    return { provider: "claude", model: normalized.model, modelOptions: normalized.modelOptions }
  }
  if (draft.provider === "codex") {
    const normalized = normalizeCodexPreference({ model, modelOptions: draft.modelOptions }, customModels)
    return { provider: "codex", model, modelOptions: normalized.modelOptions }
  }
  return { ...draft, model }
}

function withOptionChange(draft: CronModelDraft, change: ModelOptionChange): CronModelDraft {
  if (draft.provider === "claude") {
    if (change.type === "claudeReasoningEffort") {
      return { ...draft, modelOptions: { ...draft.modelOptions, reasoningEffort: change.effort } }
    }
    if (change.type === "contextWindow") {
      return { ...draft, modelOptions: { ...draft.modelOptions, contextWindow: change.contextWindow } }
    }
  }
  if (draft.provider === "codex") {
    if (change.type === "codexReasoningEffort") {
      return { ...draft, modelOptions: { ...draft.modelOptions, reasoningEffort: change.effort } }
    }
    if (change.type === "fastMode") {
      return { ...draft, modelOptions: { ...draft.modelOptions, fastMode: change.fastMode } }
    }
  }
  if (draft.provider === "antigravity" && change.type === "antigravityReasoningEffort") {
    return { ...draft, modelOptions: { ...draft.modelOptions, reasoningEffort: change.effort } }
  }
  return draft
}

export function cronModelPatch(
  draft: CronModelDraft,
  initial: CronModelDraft,
): Pick<CronJobPatch, "provider" | "model" | "modelOptions"> | null {
  if (draft.model === initial.model && JSON.stringify(draft.modelOptions) === JSON.stringify(initial.modelOptions)) {
    return null
  }
  const base = { provider: draft.provider, model: draft.model }
  switch (draft.provider) {
    case "claude":
      return { ...base, modelOptions: { claude: draft.modelOptions } }
    case "codex":
      return { ...base, modelOptions: { codex: draft.modelOptions } }
    case "antigravity":
      return { ...base, modelOptions: { antigravity: draft.modelOptions } }
    case "openrouter":
    case "custom":
      return { ...base, modelOptions: { [draft.provider]: draft.modelOptions } }
  }
}

export type TimeBudgetDraft = { ok: true; minutes: number | null } | { ok: false; message: string }

export function parseTimeBudgetDraft(text: string): TimeBudgetDraft {
  const trimmed = text.trim()
  if (trimmed === "") return { ok: true, minutes: null }
  const minutes = /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN
  const violation = boundViolation(TIME_BUDGET_MINUTES_BOUND, minutes)
  return violation === null ? { ok: true, minutes } : { ok: false, message: violation }
}

export const CronJobEditStore = createScopedStore<CronJobEditInit, CronJobEditDraft>(
  "CronJobEditDialog",
  (init) => (set, get) => {
    const initial = initialModelDraft(init)
    return {
      instruction: init.job.instruction,
      scheduleText: init.job.scheduleText,
      mode: init.job.mode,
      timeBudgetText: init.job.timeBudgetMinutes === undefined ? "" : String(init.job.timeBudgetMinutes),
      modelDraft: initial,
      initialModelDraft: initial,
      environmentId: init.job.environmentId ?? null,
      customModels: init.customModels,
      setInstruction: (instruction) => set({ instruction }),
      setScheduleText: (scheduleText) => set({ scheduleText }),
      setMode: (mode) => set({ mode }),
      setTimeBudgetText: (timeBudgetText) => set({ timeBudgetText }),
      setEnvironmentId: (environmentId) => set({ environmentId }),
      setModel: (model) => set({ modelDraft: withModel(get().modelDraft, model, get().customModels) }),
      applyModelOptionChange: (change) => set({ modelDraft: withOptionChange(get().modelDraft, change) }),
    }
  },
)
