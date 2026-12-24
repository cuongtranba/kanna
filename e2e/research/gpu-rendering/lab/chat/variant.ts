export type HighlightMode = "main" | "deferred" | "worker"

export interface ChatVariant {
  revealHz: number | null
  hiddenFollows: boolean
  highlight: HighlightMode
  parseCache: boolean
  css: string
}

const SHIPPED: ChatVariant = { revealHz: null, hiddenFollows: true, highlight: "main", parseCache: false, css: "" }
const ROW = "[data-transcript-row-id]"
const COMPOSITED_PULSE = "@keyframes shiny-pulse{0%,100%{opacity:.66}50%{opacity:1}}.animate-shiny-pulse{color:var(--foreground)}"

export const CHAT_VARIANTS = {
  baseline: SHIPPED,
  contain: { ...SHIPPED, css: `${ROW}{contain:layout style paint}` },
  "content-visibility": { ...SHIPPED, css: `${ROW}{content-visibility:auto;contain-intrinsic-size:auto 48px}` },
  promote: { ...SHIPPED, css: `${ROW}{will-change:transform}` },
  "composited-pulse": { ...SHIPPED, css: COMPOSITED_PULSE },
  "no-animation": { ...SHIPPED, css: "*,*::before,*::after{animation:none!important}" },
  "reveal-30": { ...SHIPPED, revealHz: 30 },
  "hidden-hold": { ...SHIPPED, hiddenFollows: false },
  "highlight-deferred": { ...SHIPPED, highlight: "deferred" },
  "highlight-worker": { ...SHIPPED, highlight: "worker" },
  "parse-cache": { ...SHIPPED, parseCache: true },
  "small-set": { ...SHIPPED, revealHz: 30, hiddenFollows: false, highlight: "deferred", css: COMPOSITED_PULSE },
  "worker-set": { ...SHIPPED, revealHz: 30, hiddenFollows: false, highlight: "worker", css: COMPOSITED_PULSE },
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
