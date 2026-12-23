import { type KeyboardEvent, type ReactNode } from "react"
import { ChevronRight, MoreHorizontal } from "lucide-react"
import { Button } from "#client/components/ui/button.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { RAIL_BUTTON_CLASS, RAIL_CHIP_CLASS, RAIL_HEADING_CLASS, RAIL_ICON_BUTTON_CLASS } from "#client/app/rail/railButton.ts"
import { Tooltip, TooltipContent, TooltipTrigger } from "#client/components/ui/tooltip.tsx"
import { cn } from "#client/lib/utils.ts"
import { StackActionsPopover, StackSectionMenu } from "#client/components/chat-ui/sidebar/Menus.tsx"
import type { StackSummary, SidebarChatRow } from "#shared/types.ts"
import { formatStackActivity } from "#shared/stack-activity.ts"
import { canFormStack, STACK_NEEDS_PROJECTS_MESSAGE } from "#shared/stacks.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { startStackChatKey } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"
import { stackMembers } from "#client/components/chat-ui/sidebar/stackMembers.ts"

interface StacksSectionProps {
  stacks: StackSummary[]
  projects: Array<{ id: string; title: string }>
  expandedStackIds: Set<string>
  onToggleExpanded: (stackId: string) => void
  onOpenCreatePanel: () => void
  onOpenStackMenu: (stackId: string) => void
  onOpenBoards?: (stackId: string) => void
  onDeleteStack?: (stackId: string) => void
  onStartChat?: (stackId: string) => Promise<void>
  renderChatCreate?: (stack: StackSummary) => ReactNode
  renderChatRow?: (chat: SidebarChatRow) => ReactNode
  chats: SidebarChatRow[]
}

export function StacksSection({
  stacks,
  projects,
  expandedStackIds,
  onToggleExpanded,
  onOpenCreatePanel,
  onOpenStackMenu,
  onOpenBoards,
  onDeleteStack,
  onStartChat,
  renderChatCreate,
  renderChatRow,
  chats,
}: StacksSectionProps): ReactNode {
  const canCreateStack = canFormStack(projects.length)

  const chatsByStackId = new Map<string, SidebarChatRow[]>()
  for (const chat of chats) {
    if (!chat.stackId) continue
    const existing = chatsByStackId.get(chat.stackId)
    if (existing) existing.push(chat)
    else chatsByStackId.set(chat.stackId, [chat])
  }

  function handleRowKeyDown(stackId: string, e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      onToggleExpanded(stackId)
    }
  }

  return (
    <div className="flex flex-col">
      <div className={cn(RAIL_HEADING_CLASS, "flex items-center gap-1")}>
        <h2 className="min-w-0 flex-1 truncate text-13 font-[550]">Stacks</h2>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="none"
              size="none"
              type="button"
              disabled={!canCreateStack}
              onClick={onOpenCreatePanel}
              className={cn(RAIL_ICON_BUTTON_CLASS, "-my-1 disabled:opacity-50")}
              aria-label="New stack"
            >
              <WorkspaceIcon name="plus" className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={4}>
            {canCreateStack ? "New stack" : STACK_NEEDS_PROJECTS_MESSAGE}
          </TooltipContent>
        </Tooltip>
      </div>

      {stacks.length === 0 ? (
        <p className="px-2.5 py-2 text-13 text-muted-foreground">
          A stack groups projects so one chat can read and write across them. Add your first stack.
        </p>
      ) : (
        <div className="flex flex-col">
          {stacks.map((stack, index) => {
            const isExpanded = expandedStackIds.has(stack.id)
            const memberProjects = stackMembers(stack, projects)
            const activityLabel = stack.activity ? formatStackActivity(stack.activity) : null

            const headerRow = (
              <div className="group/section flex select-none items-center gap-1 rounded-[9px] pr-1 transition-colors duration-150 hover:bg-hover focus-within:bg-hover motion-reduce:transition-none">
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  className={cn(RAIL_BUTTON_CLASS, "min-w-0 flex-1 cursor-pointer text-rail-text focus-visible:-outline-offset-2")}
                  onClick={() => onToggleExpanded(stack.id)}
                  onKeyDown={(e) => handleRowKeyDown(stack.id, e)}
                >
                  <ChevronRight
                    className={cn(
                      "size-4 shrink-0 text-chevron transition-transform duration-150 motion-reduce:transition-none",
                      isExpanded && "rotate-90"
                    )}
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {stack.title}
                  </span>
                  {activityLabel ? (
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {activityLabel}
                    </span>
                  ) : null}
                </div>
                <span className="shrink-0 px-1 text-13 tabular-nums text-muted-foreground">
                  {stack.memberCount}
                </span>
                {onDeleteStack ? (
                  <StackActionsPopover
                    stackTitle={stack.title}
                    onOpenBoards={onOpenBoards ? () => onOpenBoards(stack.id) : undefined}
                    onRename={() => onOpenStackMenu(stack.id)}
                    onEditMembers={() => onOpenStackMenu(stack.id)}
                    onDelete={() => onDeleteStack(stack.id)}
                  >
                    <Button
                      type="button"
                      variant="none"
                      size="none"
                      aria-label="Stack actions"
                      className={cn(RAIL_ICON_BUTTON_CLASS, "rail:opacity-0 rail:group-hover/section:opacity-100 rail:focus-visible:opacity-100 rail:data-[state=open]:opacity-100")}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <MoreHorizontal aria-hidden strokeWidth={1.7} className="size-4" />
                    </Button>
                  </StackActionsPopover>
                ) : (
                  <Button
                    type="button"
                    variant="none"
                    size="none"
                    aria-label="Stack actions"
                    className={cn(RAIL_ICON_BUTTON_CLASS, "rail:opacity-0 rail:group-hover/section:opacity-100 rail:focus-visible:opacity-100")}
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpenStackMenu(stack.id)
                    }}
                  >
                    <MoreHorizontal aria-hidden strokeWidth={1.7} className="size-4" />
                  </Button>
                )}
              </div>
            )

            return (
              <div key={stack.id}>
                {index > 0 ? (
                  <div
                    aria-hidden
                    data-testid="stack-separator"
                    className="flex select-none justify-center py-1.5"
                  >
                    <span className="pl-[0.6em] text-xs leading-none tracking-[0.6em] text-muted-foreground/50">
                      ✦ ✦ ✦
                    </span>
                  </div>
                ) : null}
                {onDeleteStack ? (
                  <StackSectionMenu
                    stackTitle={stack.title}
                    onOpenBoards={onOpenBoards ? () => onOpenBoards(stack.id) : undefined}
                    onRename={() => onOpenStackMenu(stack.id)}
                    onEditMembers={() => onOpenStackMenu(stack.id)}
                    onDelete={() => onDeleteStack(stack.id)}
                  >
                    {headerRow}
                  </StackSectionMenu>
                ) : (
                  headerRow
                )}

                {isExpanded && (
                  <div className="flex flex-col pb-1">
                    {memberProjects.map((project) => (
                      <div
                        key={project.id}
                        className="truncate py-1 pl-[37px] pr-2.5 text-13 text-muted-foreground"
                      >
                        {project.title}
                      </div>
                    ))}
                    {renderChatRow && (chatsByStackId.get(stack.id) ?? []).length > 0 && (
                      <div className="mt-0.5 flex flex-col">
                        {(chatsByStackId.get(stack.id) ?? []).map((chat) => renderChatRow(chat))}
                      </div>
                    )}
                    {onStartChat && <StartStackChatButton stackId={stack.id} onStartChat={onStartChat} />}
                    {renderChatCreate ? <div className="py-1 pl-[37px] pr-1">{renderChatCreate(stack)}</div> : null}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function StartStackChatButton({
  stackId,
  onStartChat,
}: {
  stackId: string
  onStartChat: (stackId: string) => Promise<void>
}): ReactNode {
  const pending = usePendingAction(startStackChatKey(stackId))
  return (
    <Button
      type="button"
      variant="none"
      size="none"
      pending={pending}
      className={cn(RAIL_CHIP_CLASS, "ml-[29px] mt-0.5 self-start")}
      onClick={(e) => {
        e.stopPropagation()
        runPendingAction(startStackChatKey(stackId), () => onStartChat(stackId))
      }}
    >
      {pending ? null : <WorkspaceIcon name="plus" className="size-4" />}
      New chat
    </Button>
  )
}
