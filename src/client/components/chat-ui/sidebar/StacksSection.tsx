import { type KeyboardEvent, type ReactNode } from "react"
import { ChevronRight, MoreHorizontal, Plus } from "lucide-react"
import { Button } from "#client/components/ui/button.tsx"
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
    <div className="flex flex-col mb-3">
      <div className="pl-2 pr-2 pt-2 pb-1 flex items-center gap-1">
        <span className="flex-1 min-w-0 text-xs font-semibold tracking-wide text-muted-foreground">
          Stacks
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              type="button"
              disabled={!canCreateStack}
              onClick={onOpenCreatePanel}
              className="size-6 rounded-md text-muted-foreground hover:text-foreground"
              aria-label="New stack"
            >
              <Plus className="size-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={4}>
            {canCreateStack ? "New stack" : STACK_NEEDS_PROJECTS_MESSAGE}
          </TooltipContent>
        </Tooltip>
      </div>

      {stacks.length === 0 ? (
        <p className="pl-2 pr-2 pb-2 text-xs leading-relaxed text-muted-foreground">
          A stack groups projects so one chat can read and write across them. Add your first stack.
        </p>
      ) : (
        <div className="flex flex-col gap-px">
          {stacks.map((stack, index) => {
            const isExpanded = expandedStackIds.has(stack.id)
            const memberProjects = stackMembers(stack, projects)
            const activityLabel = stack.activity ? formatStackActivity(stack.activity) : null

            const headerRow = (
              <div className="group/section pl-2 pr-2 py-1 flex items-center gap-1 select-none">
                <div
                  role="button"
                  tabIndex={0}
                  className="flex items-center gap-1.5 min-w-0 flex-1 rounded-md py-0.5 text-left hover:bg-muted/30 transition-colors duration-150 cursor-pointer"
                  onClick={() => onToggleExpanded(stack.id)}
                  onKeyDown={(e) => handleRowKeyDown(stack.id, e)}
                >
                  <ChevronRight
                    className={cn(
                      "size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
                      isExpanded && "rotate-90"
                    )}
                  />
                  <span className="truncate min-w-0 text-13 font-semibold text-foreground/80">
                    {stack.title}
                  </span>
                  {activityLabel ? (
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {activityLabel}
                    </span>
                  ) : null}
                </div>
                <span className="text-xs tabular-nums text-muted-foreground px-1.5 py-0.5 rounded bg-muted/60 shrink-0">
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
                      variant="ghost"
                      size="icon"
                      aria-label="Stack actions"
                      className="size-8 rounded-sm opacity-0 group-hover/section:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 transition-opacity duration-150"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <MoreHorizontal className="size-3.5" />
                    </Button>
                  </StackActionsPopover>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Stack actions"
                    className="size-8 rounded-sm opacity-0 group-hover/section:opacity-100 transition-opacity duration-150"
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpenStackMenu(stack.id)
                    }}
                  >
                    <MoreHorizontal className="size-3.5" />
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
                    className="flex justify-center py-1.5 select-none"
                  >
                    <span className="text-xs tracking-[0.6em] text-muted-foreground/40 pl-[0.6em] leading-none">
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
                  <div className="flex flex-col gap-px pb-1">
                    {memberProjects.map((project) => (
                      <div
                        key={project.id}
                        className="pl-[28px] pr-2 py-1 text-13 text-muted-foreground truncate"
                      >
                        {project.title}
                      </div>
                    ))}
                    {renderChatRow && (chatsByStackId.get(stack.id) ?? []).length > 0 && (
                      <div className="flex flex-col mt-0.5 pl-1">
                        {(chatsByStackId.get(stack.id) ?? []).map((chat) => renderChatRow(chat))}
                      </div>
                    )}
                    {onStartChat && <StartStackChatButton stackId={stack.id} onStartChat={onStartChat} />}
                    {renderChatCreate ? <div className="pl-[28px] pr-2 py-1">{renderChatCreate(stack)}</div> : null}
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
      variant="ghost"
      size="sm"
      pending={pending}
      className="ml-[28px] mt-1 self-start h-6 px-2 text-xs text-muted-foreground hover:text-foreground rounded-md"
      onClick={(e) => {
        e.stopPropagation()
        runPendingAction(startStackChatKey(stackId), () => onStartChat(stackId))
      }}
    >
      {pending ? null : <Plus className="size-3" />} New chat
    </Button>
  )
}
