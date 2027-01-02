import type { ReactNode } from "react"
import { Cloud, ExternalLink, Hourglass, TriangleAlert } from "lucide-react"
import type { CloudRunState, CloudRunView } from "#shared/run-environments/cloud-run.ts"
import type { WaitingRunRow } from "#shared/run-environments/runs-snapshot.ts"
import type { ChatRuntime } from "#shared/types.ts"
import { TRANSCRIPT_COLUMN_CLASS } from "#client/app/ChatPage/transcriptViewport.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"
import { RunInCloudButton } from "#client/app/run-environments/RunInCloudButton.tsx"
import { useCloudRunInUse } from "#client/app/run-environments/useCloudRunInUse.ts"
import { useWaitingLine } from "#client/app/run-environments/useWaitingLine.ts"
import { Button, buttonVariants } from "#client/components/ui/button.tsx"
import { sendCommandWithFeedback } from "#client/lib/commandFeedback.ts"
import { sharedFolderWarning } from "#client/lib/runPresentation.ts"
import { cn } from "#client/lib/utils.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useRunInLine, useRunsStore } from "#client/stores/runsStore.ts"

const CLOUD_STATE_TEXT: Readonly<Record<CloudRunState, string>> = {
  launching: "Starting in Claude cloud",
  working: "Working in Claude cloud",
  ended: "Runs in Claude cloud",
}

function NoticeBar({ icon, children, actions }: { readonly icon: ReactNode; readonly children: ReactNode; readonly actions: ReactNode }) {
  return (
    <div className={cn(TRANSCRIPT_COLUMN_CLASS, "pb-2")}>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 rounded-[14px] border border-card-border bg-field px-3.5 py-2">
        <div className="flex min-w-0 flex-[1_1_240px] items-center gap-2 text-13 text-muted-foreground">
          {icon}
          {children}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 empty:hidden">{actions}</div>
      </div>
    </div>
  )
}

function CloudRunBar({ chatId, run }: { readonly chatId: string; readonly run: CloudRunView }) {
  const socket = useOptionalKannaSocket()
  const key = pendingActionKey("chat.continueHere", chatId)
  const pending = usePendingAction(key)
  const working = run.state !== "ended"
  return (
    <NoticeBar
      icon={<Cloud aria-hidden strokeWidth={1.7} className={cn("size-4 shrink-0", working && "text-status-running")} />}
      actions={(
        <>
          {run.sessionUrl ? (
            <a href={run.sessionUrl} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}>
              Open in Claude
              <ExternalLink aria-hidden className="size-3.5" />
            </a>
          ) : null}
          {!working && run.sessionUrl ? (
            <Button
              variant="outline"
              size="sm"
              pending={pending}
              onClick={() => runPendingAction(key, () => sendCommandWithFeedback(socket, { type: "chat.continueHere", chatId }))}
            >
              Continue here
            </Button>
          ) : null}
        </>
      )}
    >
      <span className="shrink-0">{CLOUD_STATE_TEXT[run.state]}</span>
      <span className="min-w-0 truncate font-mono text-xs">{run.branch}</span>
    </NoticeBar>
  )
}

function WaitingBar({ run }: { readonly run: WaitingRunRow }) {
  const line = useWaitingLine(run)
  return (
    <NoticeBar icon={<Hourglass aria-hidden strokeWidth={1.7} className="size-4 shrink-0" />} actions={<RunInCloudButton run={run} />}>
      <span role="status" className="min-w-0 break-words">Waiting to start. {line}</span>
    </NoticeBar>
  )
}

function SharedFolderBar({ chatId }: { readonly chatId: string }) {
  const warning = useRunsStore((state) => sharedFolderWarning(state.running, chatId))
  if (warning === null) return null
  return (
    <NoticeBar icon={<TriangleAlert aria-hidden strokeWidth={1.7} className="size-4 shrink-0 text-warning-text" />} actions={null}>
      <span role="status" className="min-w-0 break-words">{warning}</span>
    </NoticeBar>
  )
}

export function ChatRunNotice({ runtime }: { readonly runtime: Pick<ChatRuntime, "chatId" | "cloudRun" | "environmentId"> }) {
  const { chatId } = runtime
  const waiting = useRunInLine(chatId)
  const cloudRun = useCloudRunInUse(runtime)
  return (
    <>
      {waiting ? <WaitingBar run={waiting} /> : null}
      <SharedFolderBar chatId={chatId} />
      {cloudRun === null ? null : <CloudRunBar chatId={chatId} run={cloudRun} />}
    </>
  )
}
