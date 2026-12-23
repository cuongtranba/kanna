import { Button } from "#client/components/ui/button.tsx"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import { useSessionStarter } from "#client/app/useSessionStarter.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useSessionScopeStore } from "#client/stores/sessionScopeStore.ts"
import { cn } from "#client/lib/utils.ts"

export function WrongProjectButton({ chatId }: { chatId: string }) {
  const autoStarted = useSessionScopeStore((state) => state.autoStarts[chatId] !== undefined)
  return autoStarted ? <TakeBackButton chatId={chatId} /> : null
}

function TakeBackButton({ chatId }: { chatId: string }) {
  const { takeBack } = useSessionStarter()
  const key = pendingActionKey("session.take-back", chatId)
  const pending = usePendingAction(key)
  return (
    <HoverHint label="Kanna chose this project. Stop and archive this session, then choose another project for the message.">
      <Button
        variant="none"
        size="none"
        pending={pending}
        onClick={() => runPendingAction(key, () => takeBack(chatId))}
        className={cn(TOUCH_HIT_AREA, "w-fit shrink-0 rounded-sm text-xs leading-[1.4] font-normal text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand")}
      >
        Wrong project?
      </Button>
    </HoverHint>
  )
}
