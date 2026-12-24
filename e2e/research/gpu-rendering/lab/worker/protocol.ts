import type { LogLine } from "#e2e/research/gpu-rendering/core/workload.ts"
import type { PlainNode } from "#e2e/research/gpu-rendering/lab/worker/elementTree.ts"

export interface HighlightInput {
  source: string
  lang: string
  theme: "github-dark" | "github-light"
}

export interface WorkerJobs {
  highlight: { input: HighlightInput; output: string }
  markdown: { input: string; output: PlainNode }
  ansi: { input: string; output: LogLine[] }
  ansiBytes: { input: Uint8Array<ArrayBuffer>; output: LogLine[] }
}

export type WorkerRequest = { [Kind in keyof WorkerJobs]: { id: number; kind: Kind; input: WorkerJobs[Kind]["input"] } }[keyof WorkerJobs]

export type WorkerReply =
  | { id: number; output: WorkerJobs[keyof WorkerJobs]["output"]; workMs: number }
  | { id: number; error: string }
