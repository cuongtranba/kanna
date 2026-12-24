export interface FrameSummary {
  frames: number
  p50: number | null
  p95: number | null
  p99: number | null
  max: number | null
  dropped: number
  droppedShare: number | null
}

export interface TrialComparison {
  ratio: number
  low: number
  high: number
  separated: boolean
}

const FEWEST_TRIALS = 4

export function percentile(values: readonly number[], percent: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.max(0, Math.ceil((percent / 100) * sorted.length) - 1)] ?? null
}

export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length / 2
  return ((sorted[Math.ceil(middle) - 1] ?? Number.NaN) + (sorted[Math.floor(middle)] ?? Number.NaN)) / 2
}

export function summarizeFrames(intervalsMs: readonly number[], refreshMs: number): FrameSummary {
  const dropped = intervalsMs.reduce((total, interval) => total + Math.max(0, Math.round(interval / refreshMs) - 1), 0)
  return {
    frames: intervalsMs.length,
    p50: percentile(intervalsMs, 50),
    p95: percentile(intervalsMs, 95),
    p99: percentile(intervalsMs, 99),
    max: percentile(intervalsMs, 100),
    dropped,
    droppedShare: intervalsMs.length === 0 ? null : dropped / (intervalsMs.length + dropped),
  }
}

export function compareTrials(baseline: readonly number[], variant: readonly number[]): TrialComparison {
  const middle = median(baseline)
  const enough = Math.min(baseline.length, variant.length) >= FEWEST_TRIALS
  return {
    ratio: median(variant) / middle,
    low: Math.min(...variant) / middle,
    high: Math.max(...variant) / middle,
    separated: enough && (Math.max(...variant) < Math.min(...baseline) || Math.min(...variant) > Math.max(...baseline)),
  }
}
