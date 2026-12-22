export interface SampleSummary {
  n: number
  p50: number
  p95: number
  p99: number
  mean: number
  stdev: number
}

export function summarizeSamples(values: readonly number[]): SampleSummary {
  const sorted = [...values].sort((a, b) => a - b)
  const at = (quantile: number) => sorted[Math.min(sorted.length - 1, Math.ceil(quantile * sorted.length) - 1)] ?? Number.NaN
  const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length
  const variance = sorted.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, sorted.length - 1)
  return { n: sorted.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), mean, stdev: Math.sqrt(variance) }
}

export class SampleTable {
  readonly raw: Record<string, Record<string, number[]>> = {}

  add(metric: string, variant: string, ...values: readonly number[]): void {
    const byVariant = (this.raw[metric] ??= {})
    ;(byVariant[variant] ??= []).push(...values)
  }

  toMarkdown(): string {
    const cell = (value: number) => value.toFixed(value < 10 ? 2 : 1)
    const rows = Object.entries(this.raw).flatMap(([metric, byVariant]) =>
      Object.entries(byVariant).map(([variant, values]) => {
        const summary = summarizeSamples(values)
        const numbers = [summary.p50, summary.p95, summary.p99, summary.mean, summary.stdev].map(cell)
        return `| ${[metric, variant, String(summary.n), ...numbers].join(" | ")} |`
      }))
    return ["| Metric | Variant | n | p50 | p95 | p99 | mean | stdev |", "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |", ...rows].join("\n")
  }
}
