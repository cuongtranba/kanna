import type { ReactNode } from "react"
import type { InboundHandlerMode } from "#shared/inbound/handler.ts"
import { SearchableSelect, type SearchableOption } from "#client/components/ui/searchable-select.tsx"
import { SegmentedControl, type SegmentedOption } from "#client/components/ui/segmented-control.tsx"
import { inboundModeConsequence, inboundModeLabel } from "#client/lib/webhookPresentation.ts"
import type { InboundTargets } from "#client/lib/webhookTargets.ts"

const MODE_OPTIONS: SegmentedOption<InboundHandlerMode>[] = (["notify", "inline", "spawn"] as const).map((mode) => ({
  value: mode,
  label: inboundModeLabel(mode),
}))

interface Props {
  idPrefix: string
  mode: InboundHandlerMode
  chatId: string
  projectId: string
  modelValue: string
  targets: InboundTargets
  modelOptions: readonly SearchableOption[]
  modelHint: string
  startsTurn: boolean
  beforeModel?: ReactNode
  onModeChange: (mode: InboundHandlerMode) => void
  onChatChange: (chatId: string) => void
  onProjectChange: (projectId: string) => void
  onModelChange: (modelValue: string) => void
}

export function InboundHandlerFields(props: Props) {
  const targetId = `${props.idPrefix}-target`
  const modelId = `${props.idPrefix}-model`
  return (
    <>
      <div className="space-y-1.5">
        <span className="block text-sm font-medium text-foreground">Action</span>
        <SegmentedControl value={props.mode} onValueChange={props.onModeChange} options={MODE_OPTIONS} size="sm" />
        <p className="text-xs text-muted-foreground">{inboundModeConsequence(props.mode)}</p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor={targetId} className="block text-sm font-medium text-foreground">
          {props.mode === "spawn" ? "Project" : "Session"}
        </label>
        {props.mode === "spawn" ? (
          <SearchableSelect
            id={targetId}
            value={props.projectId}
            options={props.targets.projects}
            placeholder="Choose a project"
            searchPlaceholder="Search projects..."
            emptyMessage="Nothing to choose from yet"
            onValueChange={props.onProjectChange}
          />
        ) : (
          <SearchableSelect
            id={targetId}
            value={props.chatId}
            options={props.targets.chats}
            placeholder="Choose a session"
            searchPlaceholder="Search sessions..."
            emptyMessage="Nothing to choose from yet"
            onValueChange={props.onChatChange}
          />
        )}
      </div>

      {props.beforeModel}

      {props.startsTurn ? (
        <div className="space-y-1.5">
          <label htmlFor={modelId} className="block text-sm font-medium text-foreground">Model</label>
          <SearchableSelect
            id={modelId}
            value={props.modelValue}
            options={props.modelOptions}
            placeholder="Choose a model"
            searchPlaceholder="Search models..."
            onValueChange={props.onModelChange}
          />
          <p className="text-xs text-muted-foreground">{props.modelHint}</p>
        </div>
      ) : null}
    </>
  )
}
