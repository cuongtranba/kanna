import type { HydratedTranscriptMessage } from "#shared/types.ts"
import type { ToolRequestDecision } from "#shared/permission-policy.ts"
import { isJsonArray, type JsonObject } from "#shared/json.ts"
import { Button } from "#client/components/ui/button.tsx"
import { cn } from "#client/lib/utils.ts"
import { CARD_BOX, CARD_GHOST_ACTION, CARD_PRIMARY_ACTION } from "#client/app/ChatPage/detail/cardActions.ts"
import { StateMarkLabel } from "#client/components/ui/state-mark.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { TRANSCRIPT_CODE_CLASS } from "#client/components/messages/shared.tsx"
import { useCallback } from "react"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { selectBeaconById, useBeaconsStore } from "#client/stores/beaconsStore.ts"
import { BEACON_SCRIPT_TOOL_NAME, BEACON_TOOL_PREFIX, beaconToolOp } from "#shared/beacon-tools.ts"

export type PendingToolRequestHydrated = Extract<HydratedTranscriptMessage, { kind: "pending_tool_request" }>

type AnswerToolRequest = (toolRequestId: string, decision: ToolRequestDecision) => Promise<void>

interface Props {
  entry: PendingToolRequestHydrated
  onAnswer: AnswerToolRequest
}

interface ToolRequestResponder {
  answering: boolean
  denying: boolean
  answer: (decision: ToolRequestDecision) => void
  deny: () => void
}

const USER_CANCELED: ToolRequestDecision = { kind: "deny", reason: "user_canceled" }

function useToolRequestResponder(toolRequestId: string, onAnswer: AnswerToolRequest): ToolRequestResponder {
  const answerKey = pendingActionKey("toolRequest.answer", toolRequestId)
  const denyKey = pendingActionKey("toolRequest.deny", toolRequestId)
  const answering = usePendingAction(answerKey)
  const denying = usePendingAction(denyKey)
  const busy = answering || denying
  const answer = useCallback((decision: ToolRequestDecision) => {
    if (busy) return
    runPendingAction(answerKey, () => onAnswer(toolRequestId, decision))
  }, [busy, answerKey, onAnswer, toolRequestId])
  const deny = useCallback(() => {
    if (busy) return
    runPendingAction(denyKey, () => onAnswer(toolRequestId, USER_CANCELED))
  }, [busy, denyKey, onAnswer, toolRequestId])
  return { answering, denying, answer, deny }
}

function ToolRequestActions({ responder }: { responder: ToolRequestResponder }) {
  return (
    <div className="mt-[14px] flex flex-wrap items-center gap-[9px]">
      <Button
        variant="none"
        size="none"
        className={CARD_PRIMARY_ACTION}
        pending={responder.answering}
        disabled={responder.denying}
        onClick={() => responder.answer({ kind: "allow" })}
      >
        {responder.answering ? null : <WorkspaceIcon name="done" />}
        Allow
      </Button>
      <Button
        variant="none"
        size="none"
        className={CARD_GHOST_ACTION}
        pending={responder.denying}
        disabled={responder.answering}
        onClick={responder.deny}
      >
        {responder.denying ? null : <WorkspaceIcon name="close" />}
        Deny
      </Button>
    </div>
  )
}

function GenericPending({
  toolName,
  args,
  responder,
}: {
  toolName: string
  args: JsonObject
  responder: ToolRequestResponder
}) {
  const previewKey = (["command", "path", "url", "pattern", "query"] as const).find(
    (k) => typeof args[k] === "string" && String(args[k]).length > 0,
  )
  const previewValue = previewKey !== undefined ? args[previewKey] : undefined
  const preview = typeof previewValue === "string" ? previewValue : JSON.stringify(args)
  return (
    <div className={cn(CARD_BOX, "my-0 bg-background text-sm")}>
      <div className="flex items-baseline gap-2">
        <span className="text-muted-foreground shrink-0">Pending tool:</span>
        <span className="min-w-0 wrap-anywhere font-mono text-foreground">{toolName}</span>
      </div>
      {preview ? (
        <pre className="mt-1.5 max-h-32 overflow-auto whitespace-pre-wrap wrap-anywhere font-mono text-13 text-muted-foreground">
          {preview}
        </pre>
      ) : null}
      <ToolRequestActions responder={responder} />
    </div>
  )
}

function stringArg(args: JsonObject, key: string): string {
  const value = args[key]
  return typeof value === "string" ? value : ""
}

function beaconPayload(toolName: string, args: JsonObject): string {
  if (toolName === BEACON_SCRIPT_TOOL_NAME) return stringArg(args, "body")
  if (beaconToolOp(toolName) === "exec") {
    const execArgs = isJsonArray(args.args) ? args.args.filter((arg): arg is string => typeof arg === "string") : []
    return [stringArg(args, "cmd"), ...execArgs].join(" ")
  }
  const target = stringArg(args, "path") || stringArg(args, "root")
  const pattern = stringArg(args, "pattern")
  return pattern ? `${pattern}  in  ${target}` : target
}

function BeaconPending({
  toolName,
  args,
  responder,
}: {
  toolName: string
  args: JsonObject
  responder: ToolRequestResponder
}) {
  const beaconId = stringArg(args, "beaconId")
  const beacon = useBeaconsStore(selectBeaconById(beaconId))
  const payload = beaconPayload(toolName, args)
  const action = toolName.slice(BEACON_TOOL_PREFIX.length)
  return (
    <div className={cn(CARD_BOX, "my-0 bg-background text-sm")}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-muted-foreground shrink-0">Run on machine:</span>
        <span className="min-w-0 wrap-anywhere font-[550] text-foreground">{beacon?.label ?? beaconId}</span>
        {beacon ? (
          <span className="flex flex-wrap items-center gap-x-3 text-13 text-muted-foreground">
            <span>{beacon.os}</span>
            <StateMarkLabel tone={beacon.online ? "active" : "muted"} label={beacon.online ? "Online" : "Offline"} />
          </span>
        ) : null}
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-muted-foreground shrink-0">Action:</span>
        <span className="min-w-0 wrap-anywhere font-mono text-foreground">{action}</span>
      </div>
      {payload ? (
        <pre className={cn(TRANSCRIPT_CODE_CLASS, "mt-1.5 max-h-64 overflow-auto whitespace-pre-wrap wrap-anywhere")}>
          {payload}
        </pre>
      ) : null}
      <ToolRequestActions responder={responder} />
    </div>
  )
}

export function PendingToolRequestMessage({ entry, onAnswer }: Props) {
  const { toolRequestId, toolName, arguments: args } = entry
  const responder = useToolRequestResponder(toolRequestId, onAnswer)

  if (toolName.startsWith(BEACON_TOOL_PREFIX)) {
    return <BeaconPending toolName={toolName} args={args} responder={responder} />
  }

  return (
    <GenericPending toolName={toolName} args={args} responder={responder} />
  )
}
