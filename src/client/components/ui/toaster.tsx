import { lazy, Suspense } from "react"
import { Check, Info, TriangleAlert, X } from "lucide-react"
import type { NoticeTone } from "#client/lib/notice.tsx"

const Sonner = lazy(() => import("sonner").then((m) => ({ default: m.Toaster })))

const TONE_FILL: Readonly<Record<NoticeTone, string>> = {
  error: "bg-destructive",
  warning: "bg-warning",
  success: "bg-success",
  info: "bg-info",
}

const TONE_GLYPH: Readonly<Record<NoticeTone, typeof Check>> = {
  error: X,
  warning: TriangleAlert,
  success: Check,
  info: Info,
}

function ToneIcon({ tone }: { readonly tone: NoticeTone }) {
  const Glyph = TONE_GLYPH[tone]
  return (
    <span className={`grid size-5 shrink-0 place-items-center rounded-full text-background ${TONE_FILL[tone]}`}>
      <Glyph aria-hidden strokeWidth={2.6} className="size-3" />
    </span>
  )
}

const TONE_ICONS = {
  error: <ToneIcon tone="error" />,
  warning: <ToneIcon tone="warning" />,
  success: <ToneIcon tone="success" />,
  info: <ToneIcon tone="info" />,
}

const BELOW_NAVBAR_OFFSET = { top: 60, right: 16 }
const MOBILE_BELOW_NAVBAR_OFFSET = { top: 60, left: 12, right: 12 }
const TOAST_OPTIONS = { closeButtonAriaLabel: "Dismiss" }

export function Toaster() {
  return (
    <Suspense fallback={null}>
      <Sonner
        className="kanna-toaster"
        position="top-right"
        offset={BELOW_NAVBAR_OFFSET}
        mobileOffset={MOBILE_BELOW_NAVBAR_OFFSET}
        theme="system"
        closeButton
        expand
        visibleToasts={3}
        duration={6000}
        icons={TONE_ICONS}
        toastOptions={TOAST_OPTIONS}
      />
    </Suspense>
  )
}
