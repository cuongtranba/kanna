import type { HydratedTranscriptMessage } from "#shared/types.ts"
import { createRandom } from "#e2e/research/gpu-rendering/core/random.ts"

export type StreamKind = "prose" | "code" | "mixed"

export interface LogSpan {
  text: string
  color: number
  href?: string
}

export type LogLine = readonly LogSpan[]

const WORDS = "the transcript renders each committed entry as its own row so a long session exercises virtualization while rows vary in height and older history loads above the viewport without moving what the reader sees".split(" ")
const LOG_LEVELS = [["INFO", 2], ["WARN", 3], ["ERROR", 1], ["DEBUG", 4]] as const
const EPOCH_MS = Date.UTC(2026, 11, 24)
const CHARS_PER_BLOCK_ESTIMATE = 400

type Random = () => number

function sentence(random: Random, words: number): string {
  const body = Array.from({ length: words }, (_, index) => {
    const word = WORDS[Math.floor(random() * WORDS.length)] ?? "row"
    if (index % 17 === 9) return `**${word}**`
    if (index % 23 === 11) return `\`${word}()\``
    return word
  }).join(" ")
  return `${body[0]?.toUpperCase() ?? ""}${body.slice(1)}.`
}

function paragraph(random: Random): string {
  return Array.from({ length: 2 + Math.floor(random() * 4) }, () => sentence(random, 8 + Math.floor(random() * 14))).join(" ")
}

function codeFence(random: Random, lines: number): string {
  const body = Array.from({ length: lines }, (_, index) => `  const value${index} = await compute(${Math.floor(random() * 1_000)}, "${WORDS[index % WORDS.length]}") // step ${index}`)
  return ["```ts", "export async function block(): Promise<void> {", ...body, "}", "```"].join("\n")
}

function list(random: Random): string {
  return Array.from({ length: 3 + Math.floor(random() * 5) }, () => `- ${sentence(random, 9)}`).join("\n")
}

function table(random: Random): string {
  const rows = Array.from({ length: 4 }, (_, index) => `| ${WORDS[index]} | ${Math.floor(random() * 900)} | ${sentence(random, 4)} |`)
  return ["| Metric | Value | Note |", "| --- | --- | --- |", ...rows].join("\n")
}

function mixedBlock(random: Random): string {
  const pick = random()
  if (pick < 0.55) return paragraph(random)
  if (pick < 0.75) return codeFence(random, 6 + Math.floor(random() * 30))
  if (pick < 0.92) return list(random)
  return table(random)
}

const BLOCK_OF: Record<StreamKind, (random: Random) => string> = {
  prose: paragraph,
  code: (random) => codeFence(random, 60),
  mixed: mixedBlock,
}

export function streamMarkdown(kind: StreamKind, minimumChars: number, seed: number): string {
  const random = createRandom(seed)
  const blocks: string[] = []
  for (let length = 0; length < minimumChars; length += blocks[blocks.length - 1]?.length ?? CHARS_PER_BLOCK_ESTIMATE) {
    blocks.push(BLOCK_OF[kind](random))
  }
  return blocks.join("\n\n")
}

function messageAt(index: number, seed: number): HydratedTranscriptMessage {
  const random = createRandom(Math.imul(seed, 1_000_003) + index)
  const id = `m${index}`
  const timestamp = new Date(EPOCH_MS + index * 7_000).toISOString()
  const step = ((index % 5) + 5) % 5
  if (step === 0) return { id, kind: "user_prompt", content: sentence(random, 14), timestamp }
  if (step === 3) {
    const result = Array.from({ length: 4 + Math.floor(random() * 60) }, (_, line) => `line ${line}: ok ${Math.floor(random() * 9_999)}`).join("\n")
    return { id, kind: "tool", toolKind: "bash", toolName: "Bash", toolId: id, input: { command: `bun run test src/file${index}.test.ts`, description: "Run the suite" }, result, timestamp }
  }
  return { id, kind: "assistant_text", text: Array.from({ length: 1 + Math.floor(random() * 3) }, () => mixedBlock(random)).join("\n\n"), timestamp }
}

export function transcriptMessages(count: number, seed: number, startIndex = 0): HydratedTranscriptMessage[] {
  return Array.from({ length: count }, (_, offset) => messageAt(startIndex + offset, seed))
}

export function logLines(count: number, seed: number, startIndex = 0): LogLine[] {
  return Array.from({ length: count }, (_, offset) => {
    const index = startIndex + offset
    const random = createRandom(Math.imul(seed, 1_000_003) + index)
    const [level, color] = LOG_LEVELS[Math.floor(random() ** 3 * LOG_LEVELS.length)] ?? LOG_LEVELS[0]
    const spans: LogSpan[] = [
      { text: `${new Date(EPOCH_MS + index * 13).toISOString()} `, color: 8 },
      { text: level.padEnd(6), color },
      { text: `[worker-${Math.floor(random() * 16)}] `, color: 6 },
      { text: sentence(random, 4 + Math.floor(random() * 12)), color: 7 },
    ]
    return index % 25 === 0 ? [...spans, { text: ` https://example.test/run/${index}`, color: 4, href: `https://example.test/run/${index}` }] : spans
  })
}
