import { useMemo } from "react"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import { LiveTurnIndicator as ShippedLiveTurnIndicator } from "#client/components/messages/LiveTurnIndicator.tsx"
import { createPacedTimer } from "#e2e/research/gpu-rendering/lab/chat/pacedTimer.ts"
import { chatVariant } from "#e2e/research/gpu-rendering/lab/chat/variant.ts"

export function LiveTurnIndicator({ chatId }: { chatId: string | null }) {
  const { revealHz } = chatVariant()
  const ports = useMemo(() => (revealHz === null ? {} : { timer: createPacedTimer(timerAdapter, revealHz) }), [revealHz])
  return <ShippedLiveTurnIndicator chatId={chatId} ports={ports} />
}
