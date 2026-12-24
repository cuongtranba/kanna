export type HighlightMode = "main" | "deferred" | "worker"

export interface ChatVariant {
  revealHz: number | null
  hiddenFollows: boolean
  highlight: HighlightMode
  parseCache: boolean
  css: string
  givesUp: string
}

const SHIPPED: ChatVariant = { revealHz: null, hiddenFollows: true, highlight: "main", parseCache: false, css: "", givesUp: "nothing; this is the shipped code" }
const ROW = "[data-transcript-row-id]"
const COMPOSITED_PULSE = "@keyframes shiny-pulse{0%,100%{opacity:.66}50%{opacity:1}}.animate-shiny-pulse{color:var(--foreground)}"

export const CHAT_VARIANTS = {
  baseline: SHIPPED,
  contain: { ...SHIPPED, css: `${ROW}{contain:layout style paint}`, givesUp: "overflow outside a row is clipped" },
  "content-visibility": { ...SHIPPED, css: `${ROW}{content-visibility:auto;contain-intrinsic-size:auto 48px}`, givesUp: "rows report a placeholder height until drawn, so the scroll range is wrong" },
  promote: { ...SHIPPED, css: `${ROW}{will-change:transform}`, givesUp: "one compositor layer for every mounted row" },
  "composited-pulse": { ...SHIPPED, css: COMPOSITED_PULSE, givesUp: "the status label pulses by opacity, so its dim state is a blend, not the muted colour token" },
  "no-animation": { ...SHIPPED, css: "*,*::before,*::after{animation:none!important}", givesUp: "every animation; a probe of their cost, not a proposal" },
  "reveal-30": { ...SHIPPED, revealHz: 30, givesUp: "text appears in 30 steps a second instead of one per frame" },
  "hidden-hold": { ...SHIPPED, hiddenFollows: false, givesUp: "a hidden tab stops drawing its live text and catches up when shown" },
  "highlight-deferred": { ...SHIPPED, highlight: "deferred", givesUp: "a growing code block stays uncoloured until 250 ms after its last change" },
  "highlight-worker": { ...SHIPPED, highlight: "worker", givesUp: "the newest characters are plain for a moment, and a token cut off by the last request can briefly have the wrong colour" },
  "parse-cache": { ...SHIPPED, parseCache: true, givesUp: "nothing visible; keeps parsed blocks in memory" },
  "small-set": { ...SHIPPED, revealHz: 30, hiddenFollows: false, highlight: "deferred", css: COMPOSITED_PULSE, givesUp: "reveal-30, hidden-hold, highlight-deferred and composited-pulse together" },
  "worker-set": { ...SHIPPED, revealHz: 30, hiddenFollows: false, highlight: "worker", css: COMPOSITED_PULSE, givesUp: "reveal-30, hidden-hold, highlight-worker and composited-pulse together" },
} as const satisfies Record<string, ChatVariant>

export type ChatVariantName = keyof typeof CHAT_VARIANTS

export function isChatVariantName(name: string): name is ChatVariantName {
  return Object.hasOwn(CHAT_VARIANTS, name)
}

let active: ChatVariant = SHIPPED

export function activateChatVariant(name: ChatVariantName): ChatVariant {
  active = CHAT_VARIANTS[name]
  return active
}

export function chatVariant(): ChatVariant {
  return active
}