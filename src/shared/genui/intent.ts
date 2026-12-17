import { z } from "zod"
import { isJsonObject, safeJsonParse, type JsonObject } from "#shared/json.ts"
import { AGENT_ACTION_NAMES, type AgentActionName } from "#shared/genui/catalog.ts"
import { describeDatasetSource, metricLabel, type DatasetDecl } from "#shared/genui/datasets.ts"
import { extractKannaUiIntentFences, fenceBlock, KANNA_UI_INTENT_FENCE_LANGUAGE } from "#shared/genui/fences.ts"
import { computeVariance, formatMetricValue, valueFormatOf } from "#shared/genui/format.ts"
import { jsonObjectSchema } from "#shared/genui/json-schema.ts"
import type { DatasetFilter, QueryResult } from "#shared/genui/query.ts"
import { describeCompareMode, describePeriodSpec, type CompareMode, type PeriodSpec } from "#shared/genui/period.ts"

export const AGENT_INTENT_ACTIONS = AGENT_ACTION_NAMES
export type AgentIntentAction = AgentActionName

export const AGENT_INTENT_LABELS: Readonly<Record<AgentIntentAction, string>> = {
  "agent.ask": "Question from a view",
  "agent.investigate": "Investigation request from a view",
  "agent.fix": "Fix request from a view",
  "financial.explainVariance": "Variance explanation request from a report",
}

export const GENERIC_INTENT_LABEL = "Context from a view"

export interface IntentPayloadSummary {
  label: string
  context: JsonObject | null
}

export function describeIntentPayload(source: string): IntentPayloadSummary {
  const payload = safeJsonParse(source)
  if (payload === null || !isJsonObject(payload)) return { label: GENERIC_INTENT_LABEL, context: null }
  const action = AGENT_INTENT_ACTIONS.find((candidate) => candidate === payload.action)
  const label = action === undefined ? GENERIC_INTENT_LABEL : AGENT_INTENT_LABELS[action]
  const context = payload.context !== undefined && isJsonObject(payload.context) ? payload.context : null
  return { label, context }
}

export interface AgentIntent {
  action: AgentIntentAction
  headline: string
  context: JsonObject
}

const intentPayloadSchema = z.strictObject({
  action: z.enum(AGENT_INTENT_ACTIONS),
  context: jsonObjectSchema,
})

const HEADLINE_LIMIT = 300

function clampHeadline(text: string): string {
  const oneLine = text.replace(/\s+/g, " ").trim()
  return oneLine.length > HEADLINE_LIMIT ? `${oneLine.slice(0, HEADLINE_LIMIT - 1)}…` : oneLine
}

export function formatIntentMessage(intent: AgentIntent): string {
  const payload = JSON.stringify({ action: intent.action, context: intent.context }, null, 2)
  return `${clampHeadline(intent.headline)}\n\n${fenceBlock(KANNA_UI_INTENT_FENCE_LANGUAGE, payload)}`
}

export interface ParsedIntentMessage {
  headline: string
  action: AgentIntentAction
  context: JsonObject
}

export function parseIntentMessage(content: string): ParsedIntentMessage | null {
  const fence = extractKannaUiIntentFences(content).find((candidate) => candidate.closed)
  if (!fence) return null
  const parsed = intentPayloadSchema.safeParse(safeJsonParse(fence.source))
  if (!parsed.success) return null
  const headline = content.split("\n").find((line) => line.trim().length > 0)?.trim() ?? ""
  return { headline, action: parsed.data.action, context: parsed.data.context }
}

const FREEFORM_PREFIX: Readonly<Record<"agent.ask" | "agent.investigate" | "agent.fix", string>> = {
  "agent.ask": "",
  "agent.investigate": "Investigate",
  "agent.fix": "Fix",
}

export interface ViewContext {
  title?: string
}

export function buildFreeformIntent(
  action: "agent.ask" | "agent.investigate" | "agent.fix",
  text: string,
  context: JsonObject | undefined,
  view: ViewContext,
): AgentIntent {
  const headline = FREEFORM_PREFIX[action] ? `${FREEFORM_PREFIX[action]}: ${text}` : text
  return {
    action,
    headline,
    context: {
      ...(view.title ? { view: view.title } : {}),
      ...(action === "agent.ask" ? { question: text } : { subject: text }),
      ...(context ?? {}),
    },
  }
}

export interface ExplainVarianceInput {
  datasetId: string
  decl: DatasetDecl
  metric: string
  period?: PeriodSpec
  compareWith: CompareMode
  filters?: readonly DatasetFilter[]
  question?: string
  result: QueryResult | null
}

export function buildExplainVarianceIntent(input: ExplainVarianceInput, view: ViewContext): AgentIntent {
  const metricDef = input.decl.metrics[input.metric]
  const label = metricLabel(input.metric, metricDef)
  const format = valueFormatOf(metricDef)
  const value = input.result?.totals.values[input.metric] ?? null
  const compare = input.result?.totals.compare?.[input.metric] ?? null
  const variance = computeVariance(value, compare, format, metricDef?.direction)
  const comparisonLabel = input.result?.comparison?.label ?? describeCompareMode(input.compareWith)
  const periodLabel = input.result?.period.label ?? describePeriodSpec(input.period)
  const headline = input.question
    ? input.question
    : `Explain the ${label.toLowerCase()} variance for ${periodLabel} against ${comparisonLabel.toLowerCase()}`
  return {
    action: "financial.explainVariance",
    headline,
    context: {
      ...(view.title ? { view: view.title } : {}),
      metric: { id: input.metric, label, format: format.format, ...(format.currency ? { currency: format.currency } : {}) },
      period: periodLabel,
      comparison: comparisonLabel,
      ...(input.filters && input.filters.length > 0 ? { filters: input.filters.map((filter) => ({ ...filter })) } : {}),
      values: {
        current: value,
        baseline: compare,
        change: variance.amount,
        changeRatio: variance.ratio,
        currentText: formatMetricValue(value, format),
        baselineText: formatMetricValue(compare, format),
        changeText: variance.amountText,
        changeRatioText: variance.ratioText,
      },
      dataset: { id: input.datasetId, ...describeDatasetSource(input.decl), metrics: Object.keys(input.decl.metrics), dimensions: Object.keys(input.decl.dimensions ?? {}) },
    },
  }
}
