
import {
  CRON_MODES,
  CRON_UPDATE_FIELDS,
  isCronMode,
  type CronCommand,
  type CronJobPatch,
  type CronMode,
  type CronParseError,
  type CronParseResult,
} from "#shared/cron/types.ts"
import { CLAUDE_REASONING_OPTIONS, isClaudeReasoningEffort } from "#shared/provider-model-types.ts"
import { levenshtein, parseSchedule } from "#shared/cron/parse-schedule.ts"
import { boundViolation } from "#shared/numeric.ts"
import { TIME_BUDGET_MINUTES_BOUND } from "#shared/run-time.ts"

interface Token {
  text: string
  start: number
  end: number
}

type Outcome =
  | { ok: true; command: CronCommand }
  | { ok: false; error: Omit<CronParseError, "input"> }

const MODE_HINT = "`inline` (runs in this session, cleared each cycle) or `spawn` (a new session per run)"
const UPDATE_FIELDS_HINT = `${CRON_UPDATE_FIELDS.slice(0, -1).map((field) => `\`${field}\``).join(", ")}, or \`${CRON_UPDATE_FIELDS.at(-1)}\``
const ARM_SHAPE = "`/cron <instruction> <inline|spawn> <schedule>`"

export const CRON_USAGE_LINES: readonly string[] = [
  "/cron <instruction> inline|spawn <schedule>",
  "/cron list · /cron remove <id> · /cron pause <id> · /cron resume <id>",
  "schedules: `0 9 * * 1-5` · `*/30 * * * * *` (leading second) · @hourly @daily @weekly @monthly · every 30s / every 5m / every 2h",
]

export function formatCronCommand(command: { instruction: string; mode: CronMode; scheduleText: string }): string {
  return `/cron ${command.instruction} ${command.mode} ${command.scheduleText}`
}

export const CRON_EXAMPLE_COMMAND = formatCronCommand({ instruction: "check CI and report failures", mode: "inline", scheduleText: "every 5m" })

export function parseCronCommand(content: string): CronParseResult | null {
  const line = content.trim()
  const firstToken = /^\S+/.exec(line)?.[0]
  if (firstToken !== "/cron") return null

  const outcome = parseCronLine(line)
  if (outcome.ok) return outcome
  return { ok: false, error: { ...outcome.error, input: line } }
}

function parseCronLine(line: string): Outcome {
  if (line.includes("\n")) {
    return {
      ok: false,
      error: {
        part: "multiline",
        message: "a /cron command must be a single-line message",
      },
    }
  }

  const tokens = tokenize(line)
  if (tokens.length === 1) return { ok: true, command: { sub: "help" } }
  if (tokens.length === 2 && tokens[1]!.text.toLowerCase() === "help") {
    return { ok: true, command: { sub: "help" } }
  }

  const subcommand = parseSubcommand(line, tokens)
  if (subcommand) return subcommand

  return parseArm(line, tokens)
}

function tokenize(line: string): Token[] {
  const tokens: Token[] = []
  const re = /\S+/g
  for (let match = re.exec(line); match !== null; match = re.exec(line)) {
    tokens.push({ text: match[0], start: match.index, end: match.index + match[0].length })
  }
  return tokens
}

function parseSubcommand(line: string, tokens: Token[]): Outcome | null {
  const first = tokens[1]!.text.toLowerCase()
  const modeLater = tokens.slice(2).some((token) => isCronMode(token.text))

  if (first === "update") return parseUpdate(line, tokens, modeLater)

  if (modeLater) return null

  if (first === "list") {
    if (tokens.length === 2) return { ok: true, command: { sub: "list" } }
    return {
      ok: false,
      error: {
        part: "subcommand",
        message: `unexpected arguments after \`list\`: "${line.slice(tokens[2]!.start)}"`,
        suggestion: "/cron list",
      },
    }
  }

  if (first === "remove" || first === "pause" || first === "resume") {
    if (tokens.length === 3) {
      return { ok: true, command: { sub: first, jobId: tokens[2]!.text } }
    }
    if (tokens.length === 2) {
      return {
        ok: false,
        error: {
          part: "subcommand",
          message: `\`/cron ${first}\` needs a job id — run \`/cron list\` to see them`,
          suggestion: "/cron list",
        },
      }
    }
    return {
      ok: false,
      error: {
        part: "subcommand",
        message: `\`/cron ${first}\` takes exactly one job id, got "${line.slice(tokens[2]!.start)}"`,
        suggestion: validateSuggestion(`/cron ${first} ${tokens[2]!.text}`),
      },
    }
  }

  return null
}

function parseUpdate(line: string, tokens: Token[], modeLater: boolean): Outcome | null {
  const jobId = tokens[2]?.text

  if (tokens.length < 4) {
    if (modeLater) return null
    if (!jobId) {
      return {
        ok: false,
        error: {
          part: "subcommand",
          message: "`/cron update` needs a job id and a field — run `/cron list` to see armed jobs",
          suggestion: "/cron list",
        },
      }
    }
    return {
      ok: false,
      error: {
        part: "subcommand",
        message: `\`/cron update ${jobId}\` needs a field: ${UPDATE_FIELDS_HINT}`,
        suggestion: "/cron list",
      },
    }
  }

  const field = tokens[3]!.text.toLowerCase()

  if (field === "mode") {
    if (tokens.length !== 5) return null
    return parseUpdateMode(tokens)
  }

  if (field === "schedule" || field === "instruction") {
    if (modeLater) return null
    return parseUpdateFieldValue(line, tokens, field)
  }

  if (field === "model" || field === "effort") {
    if (modeLater) return null
    return parseUpdateModelField(tokens, field)
  }

  if (field === "time_budget") {
    if (modeLater) return null
    return parseUpdateTimeBudget(tokens)
  }

  if (modeLater) return null
  return {
    ok: false,
    error: {
      part: "subcommand",
      message:
        `\`/cron update\` accepts ${UPDATE_FIELDS_HINT} as the field${field ? `, got "${field}"` : ""}`,
    },
  }
}

function parseUpdateMode(tokens: Token[]): Outcome {
  const jobId = tokens[2]!.text
  const value = tokens[4]!.text
  if (!isCronMode(value)) {
    return {
      ok: false,
      error: {
        part: "subcommand",
        message: `\`/cron update\` mode expects \`inline\` or \`spawn\`, got "${value}"`,
      },
    }
  }
  return { ok: true, command: { sub: "update", jobId, patch: { mode: value } } }
}

function parseUpdateTimeBudget(tokens: Token[]): Outcome {
  const jobId = tokens[2]!.text
  if (tokens.length !== 5) {
    return {
      ok: false,
      error: {
        part: "subcommand",
        message: `\`/cron update\` time_budget takes exactly one value (minutes, or \`off\`), got ${tokens.length - 4}`,
      },
    }
  }
  const value = tokens[4]!.text
  if (value.toLowerCase() === "off") return { ok: true, command: { sub: "update", jobId, patch: { timeBudgetMinutes: null } } }
  const minutes = /^\d+$/.test(value) ? Number(value) : Number.NaN
  const violation = boundViolation(TIME_BUDGET_MINUTES_BOUND, minutes)
  if (violation !== null) {
    return { ok: false, error: { part: "subcommand", message: `\`/cron update\` time_budget expects whole minutes or \`off\`: ${violation}` } }
  }
  return { ok: true, command: { sub: "update", jobId, patch: { timeBudgetMinutes: minutes } } }
}

function parseUpdateModelField(tokens: Token[], field: "model" | "effort"): Outcome {
  const jobId = tokens[2]!.text
  if (tokens.length !== 5) {
    return {
      ok: false,
      error: {
        part: "subcommand",
        message: `\`/cron update\` ${field} takes exactly one value, got ${tokens.length - 4}`,
      },
    }
  }
  const value = tokens[4]!.text
  if (field === "model") return { ok: true, command: { sub: "update", jobId, patch: { model: value } } }
  if (!isClaudeReasoningEffort(value)) {
    const options = CLAUDE_REASONING_OPTIONS.map((option) => `\`${option.id}\``).join(", ")
    return {
      ok: false,
      error: {
        part: "subcommand",
        message: `\`/cron update\` effort expects one of ${options}, got "${value}"`,
      },
    }
  }
  return { ok: true, command: { sub: "update", jobId, patch: { modelOptions: { claude: { reasoningEffort: value } } } } }
}

function parseUpdateFieldValue(line: string, tokens: Token[], field: "schedule" | "instruction"): Outcome {
  const jobId = tokens[2]!.text
  const valueText = tokens[4] !== undefined ? line.slice(tokens[4].start).trim() : ""

  if (field === "instruction") {
    if (!valueText) {
      return {
        ok: false,
        error: {
          part: "instruction",
          message: "`/cron update` instruction needs a value",
        },
      }
    }
    const patch: CronJobPatch = { instruction: valueText }
    return { ok: true, command: { sub: "update", jobId, patch } }
  }

  if (!valueText) {
    return {
      ok: false,
      error: {
        part: "schedule",
        message:
          "missing schedule value — expected 5- or 6-field cron (e.g. `0 9 * * 1`), a shortcut (`@daily`), or an interval (`every 5m`)",
      },
    }
  }
  const parsed = parseSchedule(valueText)
  if (!parsed.ok) {
    return {
      ok: false,
      error: {
        part: parsed.part,
        message: parsed.message,
        suggestion:
          parsed.correctedSchedule !== undefined
            ? validateSuggestion(`/cron update ${jobId} schedule ${parsed.correctedSchedule}`)
            : undefined,
      },
    }
  }
  const patch: CronJobPatch = { schedule: parsed.schedule, scheduleText: valueText }
  return { ok: true, command: { sub: "update", jobId, patch } }
}

function parseArm(line: string, tokens: Token[]): Outcome {
  if (line[tokens[1]!.start] === '"') return parseQuotedArm(line, tokens)

  let modeIndex = -1
  let mode: CronMode | null = null
  for (let i = tokens.length - 1; i >= 1; i--) {
    const text = tokens[i]!.text
    if (isCronMode(text)) {
      modeIndex = i
      mode = text
      break
    }
  }
  if (mode === null || modeIndex === -1) return missingModeError(line, tokens)

  const instruction = line.slice(tokens[1]!.start, tokens[modeIndex]!.start).trim()
  const scheduleText = stripQuotes(line.slice(tokens[modeIndex]!.end).trim())
  return finishArm(instruction, mode, scheduleText)
}

function parseQuotedArm(line: string, tokens: Token[]): Outcome {
  const openIndex = tokens[1]!.start
  const closeIndex = line.indexOf('"', openIndex + 1)
  if (closeIndex === -1) {
    return {
      ok: false,
      error: { part: "instruction", message: "unclosed quote in instruction" },
    }
  }
  const instruction = line.slice(openIndex + 1, closeIndex).trim()
  const rest = tokenize(line.slice(closeIndex + 1))
  const firstText = rest[0]?.text
  if (firstText === undefined || !isCronMode(firstText)) {
    const got = firstText === undefined ? "nothing" : `"${firstText}"`
    return {
      ok: false,
      error: {
        part: "mode",
        message: `expected ${MODE_HINT} after the quoted instruction, got ${got}`,
      },
    }
  }
  const mode = firstText
  const scheduleText = stripQuotes(
    line
      .slice(closeIndex + 1)
      .slice(rest[0]!.end)
      .trim(),
  )
  return finishArm(instruction, mode, scheduleText)
}

function finishArm(instruction: string, mode: CronMode, scheduleText: string): Outcome {
  if (instruction === "") {
    return {
      ok: false,
      error: {
        part: "instruction",
        message: `missing instruction — the shape is ${ARM_SHAPE}`,
      },
    }
  }
  if (scheduleText === "") {
    return {
      ok: false,
      error: {
        part: "schedule",
        message:
          "missing schedule after the mode — expected 5- or 6-field cron (e.g. `0 9 * * 1`, `*/30 * * * * *`), a shortcut (`@daily`), or an interval (`every 30s`, `every 5m`)",
      },
    }
  }

  const parsed = parseSchedule(scheduleText)
  if (!parsed.ok) {
    return {
      ok: false,
      error: {
        part: parsed.part,
        message: parsed.message,
        suggestion:
          parsed.correctedSchedule !== undefined
            ? validateSuggestion(formatCronCommand({ instruction, mode, scheduleText: parsed.correctedSchedule }))
            : undefined,
      },
    }
  }

  return {
    ok: true,
    command: { sub: "arm", instruction, mode, schedule: parsed.schedule, scheduleText },
  }
}

function missingModeError(line: string, tokens: Token[]): Outcome {
  for (let i = tokens.length - 2; i >= 2; i--) {
    const token = tokens[i]!
    const nearest = nearestMode(token.text)
    if (nearest === null) continue
    if (!parseSchedule(stripQuotes(line.slice(token.end).trim())).ok) continue
    const corrected = `${line.slice(0, token.start)}${nearest}${line.slice(token.end)}`
    return {
      ok: false,
      error: {
        part: "mode",
        message: `unknown mode "${token.text}" — expected ${MODE_HINT}`,
        suggestion: validateSuggestion(corrected),
      },
    }
  }

  for (const suffixLength of [5, 2, 1]) {
    const firstScheduleToken = tokens.length - suffixLength
    if (firstScheduleToken < 2) continue
    const scheduleText = line.slice(tokens[firstScheduleToken]!.start)
    if (!parseSchedule(stripQuotes(scheduleText.trim())).ok) continue
    const instruction = line.slice(tokens[1]!.start, tokens[firstScheduleToken]!.start).trim()
    return {
      ok: false,
      error: {
        part: "mode",
        message: `missing mode — expected ${MODE_HINT} between the instruction and the schedule`,
        suggestion: validateSuggestion(formatCronCommand({ instruction, mode: "inline", scheduleText: scheduleText.trim() })),
      },
    }
  }

  return {
    ok: false,
    error: {
      part: "mode",
      message: `missing mode — the shape is ${ARM_SHAPE}, where mode is ${MODE_HINT}`,
    },
  }
}

function nearestMode(token: string): CronMode | null {
  const lowered = token.toLowerCase()
  return CRON_MODES.find((mode) => levenshtein(lowered, mode, 2) <= 2) ?? null
}

function stripQuotes(text: string): string {
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    return text.slice(1, -1).trim()
  }
  return text
}

function validateSuggestion(candidate: string): string | undefined {
  const reparsed = parseCronCommand(candidate)
  return reparsed?.ok === true ? candidate : undefined
}
