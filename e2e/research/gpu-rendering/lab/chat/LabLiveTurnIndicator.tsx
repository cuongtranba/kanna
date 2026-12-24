import { createContext, useContext, useMemo } from "react"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import { LiveTurnIndicator as ShippedLiveTurnIndicator } from "#client/components/messages/LiveTurnIndicator.tsx"
import { createPacedTimer } from "#e2e/research/gpu-rendering/lab/chat/pacedTimer.ts"
import { chatVariant } from "#e2e/research/gpu-rendering/lab/chat/variant.ts"

export const ShownContext = createContext(true)

export function LiveTurnIndicator({ chatId }: { chatId: string | null }) {
  const { revealHz, hiddenFollows } = chatVariant()
  const shown = useContext(ShownContext)
  const ports = useMemo(() => (revealHz === null ? {} : { timer: createPacedTimer(timerAdapter, revealHz) }), [revealHz])
  if (!shown && !hiddenFollows) return null
  return <ShippedLiveTurnIndicator chatId={chatId} ports={ports} />
}
