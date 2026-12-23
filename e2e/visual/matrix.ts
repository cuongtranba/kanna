export const VISUAL_PORT = 3297
export const REFERENCE_PORT = 3296
export const FIXTURE_CLOCK = Date.parse("2026-12-17T14:00:00.000Z")
export const VISUAL_LOCALE = { locale: "en-US", timezoneId: "UTC" } as const
export const REFERENCE_SHA256 = "0d3757d139e4a91ece42429e5670c0a81488b110e66ea44243f287f835d0b760"
export const FRAME_NAME = "kanna-visual"
export const DETAIL_CHAT = "Unify the session sidebar"
export const DRAWER_MAX_WIDTH = 800

export interface VisualFixture {
  baseUrl: string
  chats: Record<string, string>
  projects: Record<string, string>
}

export const REFERENCE_VIEWS = ["projects", "project-overview", "project-sessions", "project-changes", "detail-changes", "detail-activity", "detail-running", "detail-completed"] as const
export const REFERENCE_DIALOGS = ["dialog-search", "dialog-queue", "dialog-display", "dialog-automations", "dialog-new-project"] as const
export const APP_EXTENSIONS = ["project-checkouts"] as const
export type ReferenceView = (typeof REFERENCE_VIEWS)[number]
export type ReferenceDialog = (typeof REFERENCE_DIALOGS)[number]
export type AppExtension = (typeof APP_EXTENSIONS)[number]
export type VisualState = "home" | "detail" | "drawer" | "inspector" | AppExtension | ReferenceView | ReferenceDialog

export interface Viewport {
  width: number
  height: number
}

export interface VisualCase extends Viewport {
  state: VisualState
  name: string
}

export const VIEWPORTS: readonly Viewport[] = [
  { width: 390, height: 844 },
  { width: 580, height: 800 },
  { width: 581, height: 800 },
  { width: 650, height: 800 },
  { width: 651, height: 800 },
  { width: 767, height: 800 },
  { width: 768, height: 800 },
  { width: 800, height: 800 },
  { width: 801, height: 800 },
  { width: 1000, height: 800 },
  { width: 1001, height: 800 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]

function statesAt(width: number): VisualState[] {
  return width <= DRAWER_MAX_WIDTH ? ["home", "detail", "drawer"] : ["home", "detail", "inspector"]
}

const caseOf = (viewport: Viewport, state: VisualState): VisualCase => ({ ...viewport, state, name: state + "-" + String(viewport.width) + "x" + String(viewport.height) })

export const CORE_VIEWPORTS: readonly Viewport[] = [{ width: 390, height: 844 }, { width: 1440, height: 900 }]

const REFERENCE_SURFACE_CASES: readonly VisualCase[] = CORE_VIEWPORTS.flatMap((viewport) => [...REFERENCE_VIEWS, ...REFERENCE_DIALOGS].map((state) => caseOf(viewport, state)))

const EXTENSION_CASES: readonly VisualCase[] = CORE_VIEWPORTS.flatMap((viewport) => APP_EXTENSIONS.map((state) => caseOf(viewport, state)))

export const VISUAL_CASES: readonly VisualCase[] = [...VIEWPORTS.flatMap((viewport) => statesAt(viewport.width).map((state) => caseOf(viewport, state))), ...REFERENCE_SURFACE_CASES, ...EXTENSION_CASES]

export function isDialogState(state: VisualState): state is ReferenceDialog {
  return REFERENCE_DIALOGS.some((dialog) => dialog === state)
}

export interface DialogReport {
  title: string | null
  scope: string | null
  focusInside: boolean
  focusVisible: boolean
  focusRing: boolean
  ringGaps: string[]
  tabStrangers: string[]
  restored: boolean
  scrollTop: number
  insideViewport: boolean
  unreachableControls: string[]
  tabStops: number
  tabEscapes: string[]
  tabMissed: string[]
  backgroundHits: string[]
  backgroundFocusable: string[]
  shellHidden: boolean
}

export const PARITY_CASES: readonly VisualCase[] = VISUAL_CASES.filter((c) => c.state !== "inspector" && !APP_EXTENSIONS.some((extension) => extension === c.state))

export interface LayoutReport {
  viewport: { width: number; height: number; dpr: number }
  horizontalOverflow: { scrollWidth: number; clientWidth: number } | null
  offscreenControls: string[]
  clippedControls: string[]
  coveredControls: string[]
  overlappingContent: string[]
  unreachableControls: string[]
  modalScope: string | null
}

declare module "vitest/browser" {
  interface BrowserCommands {
    kannaShow: (fixture: VisualFixture, visualCase: VisualCase) => Promise<LayoutReport>
    referenceShow: (referenceUrl: string, visualCase: VisualCase) => Promise<Viewport>
    baselineSize: (name: string) => Promise<Viewport | null>
    kannaDialog: () => Promise<DialogReport | null>
    focusRingPaint: () => Promise<string[]>
    kannaCoveredFocusRing: () => Promise<{ focused: string; clean: string[]; covered: string[]; coveredElsewhere: string[] }>
  }
}

declare module "vitest" {
  interface ProvidedContext {
    kannaVisual: VisualFixture
    kannaReferenceUrl: string
  }
}
