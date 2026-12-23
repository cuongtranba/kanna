import { readFileSync } from "node:fs"

const RealDate = Date
const clockFile = process.env.KANNA_VISUAL_CLOCK_FILE
let shift = null
let frozenAt = null

function movesForward(at) {
  return (shift === null && frozenAt === null) || at >= now()
}

function refresh() {
  try {
    const text = readFileSync(clockFile, "utf8").trim()
    if (!/^(freeze:)?-?\d+$/.test(text)) return
    if (text.startsWith("freeze:")) {
      const at = Number(text.slice("freeze:".length))
      if (Number.isFinite(at) && movesForward(at)) frozenAt = at
      return
    }
    const next = Number(text)
    if (Number.isFinite(next) && movesForward(RealDate.now() + next)) {
      shift = next
      frozenAt = null
    }
  } catch {}
}

function now() {
  return frozenAt ?? RealDate.now() + (shift ?? 0)
}

if (clockFile) {
  refresh()
  setInterval(refresh, 50).unref()
}

class FixtureDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(now())
    else super(...args)
  }
  static now() {
    return now()
  }
}

globalThis.Date = FixtureDate
