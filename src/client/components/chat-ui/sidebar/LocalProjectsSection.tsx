import { memo, type ReactNode, useCallback, useMemo } from "react"
import { ChevronRight, GripVertical, MoreHorizontal, Star } from "lucide-react"
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCenter,
  type ClientRect,
  type CollisionDetection,
  type DragEndEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core"
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Button } from "#client/components/ui/button.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { Tooltip, TooltipContent, TooltipTrigger } from "#client/components/ui/tooltip.tsx"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { AnimatePresence, MotionReveal } from "#client/components/ui/motion-reveal.tsx"
import { MOTION_DURATION } from "#client/lib/motion/index.ts"
import type { SidebarChatRow, SidebarProjectGroup } from "#shared/types.ts"
import { APP_NAME } from "#shared/branding.ts"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import { openContextMenuFromButton } from "#client/lib/openContextMenuFromButton.ts"
import { cn } from "#client/lib/utils.ts"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { RAIL_BUTTON_CLASS, RAIL_CHIP_CLASS, RAIL_HEADING_CLASS, RAIL_ICON_BUTTON_CLASS, railButtonClass } from "#client/app/rail/railButton.ts"
import { ProjectSectionMenu } from "#client/components/chat-ui/sidebar/Menus.tsx"
import { InstructionsDialog } from "#client/components/chat-ui/sidebar/InstructionsDialog.tsx"
import { HarnessDialog } from "#client/components/chat-ui/sidebar/HarnessDialog.tsx"
import { useSetProjectHarness } from "#client/app/useSetProjectHarness.ts"
import { harnessOf, type HarnessProfile } from "#shared/harness-profile.ts"
import { useKannaSidebarStore } from "#client/stores/kannaSidebarStore.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import {
  REORDER_PROJECT_GROUPS_KEY,
  createChatKey,
  projectActionKey,
  useProjectPending,
  type ProjectAction,
} from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"

interface Props {
  projectGroups: SidebarProjectGroup[]
  heading?: string
  editorLabel: string
  collapsedSections: Set<string>
  expandedGroups: Set<string>
  onToggleSection: (key: string) => void
  onToggleExpandedGroup: (key: string) => void
  renderChatRow: (chat: SidebarChatRow) => ReactNode
  onShowArchivedProject?: (projectId: string) => void
  onNewLocalChat?: (localPath: string) => Promise<void>
  onCopyPath?: (localPath: string) => Promise<void>
  onOpenExternalPath?: (action: "open_finder" | "open_editor", localPath: string) => Promise<void>
  onHideProject?: (projectId: string) => Promise<void>
  onDeleteProject?: (projectId: string) => Promise<void>
  onOpenBoards?: (projectId: string) => void
  onToggleStar?: (projectId: string, starred: boolean) => Promise<void>
  onSetInstructions?: (projectId: string, instructions: string) => Promise<void>
  onReorderGroups?: (newOrder: string[]) => Promise<void>
  projectLabels?: ReadonlyMap<string, string>
  isConnected?: boolean
  startingLocalPath?: string | null
  dom?: DomPort
}

type SortableProjectGroupProps = Omit<Props, "projectGroups" | "heading" | "onReorderGroups" | "dom"> & {
  group: SidebarProjectGroup
  dom: DomPort
}

const DRAG_REORDER_TRIGGER_OFFSET_PX = 20

type RectLookup = {
  get(id: UniqueIdentifier): ClientRect | undefined
}

function getRectCenterY(rect: Pick<ClientRect, "top" | "height">) {
  return rect.top + rect.height / 2
}

function EmptyProjectChatButton({
  localPath,
  onNewLocalChat,
  isConnected,
  pending,
}: {
  localPath: string
  onNewLocalChat: (localPath: string) => void
  isConnected?: boolean
  pending: boolean
}) {
  const disabled = !isConnected || pending

  return (
    <HoverHint label={!isConnected ? `Start ${APP_NAME} to connect` : "New session"}>
    <button
      type="button"
      disabled={disabled}
      aria-busy={pending || undefined}
      className={railButtonClass(false, cn("text-muted-foreground", disabled && "cursor-not-allowed opacity-50"))}
      onClick={() => onNewLocalChat(localPath)}
    >
      <span className="flex size-4 shrink-0 items-center justify-center" aria-hidden>
        {pending ? <Spinner /> : <WorkspaceIcon name="plus" className="size-4" />}
      </span>
      <span className="min-w-0 flex-1 truncate">
        New session
      </span>
    </button>
    </HoverHint>
  )
}

export function getProjectGroupReorderPreviewTargetId({
  activeId,
  groupIds,
  collisionRect,
  droppableRects,
}: {
  activeId: string
  groupIds: string[]
  collisionRect: Pick<ClientRect, "top">
  droppableRects: RectLookup
}) {
  const activeIndex = groupIds.indexOf(activeId)
  if (activeIndex === -1) return null

  const activeRect = droppableRects.get(activeId)
  if (!activeRect) return null

  const previewTriggerY = collisionRect.top + DRAG_REORDER_TRIGGER_OFFSET_PX

  if (collisionRect.top > activeRect.top) {
    for (let index = groupIds.length - 1; index > activeIndex; index--) {
      const rect = droppableRects.get(groupIds[index])
      if (!rect) continue
      if (previewTriggerY >= getRectCenterY(rect)) {
        return groupIds[index]
      }
    }

    return activeId
  }

  if (collisionRect.top < activeRect.top) {
    for (let index = 0; index < activeIndex; index++) {
      const rect = droppableRects.get(groupIds[index])
      if (!rect) continue
      if (previewTriggerY <= getRectCenterY(rect)) {
        return groupIds[index]
      }
    }

    return activeId
  }

  return activeId
}

const SortableProjectGroup = memo(({
  group,
  editorLabel,
  collapsedSections,
  expandedGroups,
  onToggleSection,
  onToggleExpandedGroup,
  renderChatRow,
  onShowArchivedProject,
  onNewLocalChat,
  onCopyPath,
  onOpenExternalPath,
  onHideProject,
  onDeleteProject,
  onOpenBoards,
  onToggleStar,
  onSetInstructions,
  projectLabels,
  isConnected,
  startingLocalPath,
  dom,
}: SortableProjectGroupProps) => {
  const { groupKey, localPath } = group
  const label = projectLabels?.get(groupKey) ?? fileNameOfPath(localPath)
  const isExpanded = expandedGroups.has(groupKey)
  const isEmptyProject = group.chats.length === 0
  const hasMore = group.olderChats.length > 0
  const cascadeCount = group.previewChats.length + (isExpanded ? group.olderChats.length : 0)
  const hasProjectMenu = Boolean(onHideProject && onCopyPath && onOpenExternalPath)
  const instructionsOpen = useKannaSidebarStore((s) => s.instructionsProjectId === groupKey)
  const setInstructionsProjectId = useKannaSidebarStore((s) => s.setInstructionsProjectId)

  const handleInstructionsOpenChange = useCallback(
    (open: boolean) => setInstructionsProjectId(open ? groupKey : null),
    [groupKey, setInstructionsProjectId],
  )
  const onSetHarness = useSetProjectHarness()
  const harnessOpen = useKannaSidebarStore((s) => s.harnessProjectId === groupKey)
  const setHarnessProjectId = useKannaSidebarStore((s) => s.setHarnessProjectId)
  const handleHarnessOpenChange = useCallback(
    (open: boolean) => setHarnessProjectId(open ? groupKey : null),
    [groupKey, setHarnessProjectId],
  )
  const projectPending = useProjectPending(groupKey)
  const newChatPending = usePendingAction(createChatKey(groupKey)) || startingLocalPath === localPath
  const launch = useCallback((action: ProjectAction, run: () => Promise<void>) => {
    runPendingAction(projectActionKey(action, groupKey), run)
  }, [groupKey])
  const handleNewLocalChat = useCallback((path: string) => {
    if (!onNewLocalChat) return
    runPendingAction(createChatKey(groupKey), () => onNewLocalChat(path))
  }, [groupKey, onNewLocalChat])
  const handleSaveInstructions = useCallback((instructions: string) => {
    if (!onSetInstructions) return
    launch("project.setInstructions", () => onSetInstructions(groupKey, instructions))
  }, [groupKey, launch, onSetInstructions])

  const handleSaveHarness = useCallback((harness: HarnessProfile) => {
    if (!onSetHarness) return
    launch("project.setHarness", () => onSetHarness(groupKey, harness))
  }, [groupKey, launch, onSetHarness])

  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: groupKey })

  const style = {
    transform: CSS.Translate.toString(transform ? { ...transform, x: 0 } : null),
    transition: isDragging ? undefined : transition,
  }

  const header = (
    <div
      aria-busy={projectPending || undefined}
      className={cn(
        "group/header sticky top-0 z-10 flex select-none items-center gap-0.5 rounded-[9px] bg-shell pr-1 transition-colors duration-150 hover:bg-hover focus-within:bg-hover motion-reduce:transition-none",
        isDragging && "opacity-50"
      )}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        aria-label="Drag to reorder project"
        className={cn(
          "absolute left-0 top-1/2 z-10 flex h-8 w-2.5 -translate-y-1/2 cursor-grab touch-none items-center justify-center rounded-[5px] text-chevron transition-opacity duration-150 active:cursor-grabbing max-rail:h-11 max-rail:w-7 motion-reduce:transition-none",
          "opacity-0 rail:group-hover/section:opacity-100 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand",
          isDragging && "opacity-100 cursor-grabbing"
        )}
        {...listeners}
        {...attributes}
      >
        <GripVertical aria-hidden className="size-3" />
      </button>
      <button
        type="button"
        onClick={() => onToggleSection(groupKey)}
        aria-expanded={!collapsedSections.has(groupKey)}
        className={cn(RAIL_BUTTON_CLASS, "min-w-0 flex-1 font-[550] text-rail-text-active focus-visible:-outline-offset-2")}
      >
        <ChevronRight
          className={cn(
            "size-4 shrink-0 text-chevron transition-transform duration-[var(--motion-quick)] motion-reduce:transition-none",
            !collapsedSections.has(groupKey) && "rotate-90"
          )}
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="min-w-0 truncate">
              {label}
            </span>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={4}>
            {localPath}
          </TooltipContent>
        </Tooltip>
      </button>
      {group.starredAt !== undefined && (
        <Star className="size-3.5 shrink-0 fill-current text-status-waiting" aria-label="Starred" />
      )}
      {(hasProjectMenu || onNewLocalChat) && (
        <div className={cn(
          "flex shrink-0 items-center gap-px transition-opacity duration-[var(--motion-quick)] motion-reduce:transition-none rail:group-hover/header:opacity-100 rail:focus-within:opacity-100",
          projectPending || newChatPending ? "rail:opacity-100" : "rail:opacity-0",
        )}>
          {hasProjectMenu ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <ProjectSectionMenu
                  editorLabel={editorLabel}
                  starred={group.starredAt !== undefined}
                  onCopyPath={() => { if (onCopyPath) launch("project.copyPath", () => onCopyPath(localPath)) }}
                  onShowArchived={() => onShowArchivedProject?.(groupKey)}
                  onOpenInFinder={() => { if (onOpenExternalPath) launch("project.openFinder", () => onOpenExternalPath("open_finder", localPath)) }}
                  onOpenInEditor={() => { if (onOpenExternalPath) launch("project.openEditor", () => onOpenExternalPath("open_editor", localPath)) }}
                  onToggleStar={() => { if (onToggleStar) launch("project.setStar", () => onToggleStar(groupKey, group.starredAt === undefined)) }}
                  onEditInstructions={onSetInstructions ? () => setInstructionsProjectId(groupKey) : undefined}
                  onEditHarness={onSetHarness ? () => setHarnessProjectId(groupKey) : undefined}
                  onHide={() => { if (onHideProject) launch("project.remove", () => onHideProject(groupKey)) }}
                  onDelete={onDeleteProject ? () => launch("project.delete", () => onDeleteProject(groupKey)) : undefined}
                  onOpenBoards={onOpenBoards ? () => onOpenBoards(groupKey) : undefined}
                >
                  <Button
                    variant="none"
                    size="none"
                    className={RAIL_ICON_BUTTON_CLASS}
                    onClick={(event) => openContextMenuFromButton(event, dom)}
                    aria-label="Project options"
                    aria-busy={projectPending || undefined}
                  >
                    {projectPending ? <Spinner /> : <MoreHorizontal aria-hidden strokeWidth={1.7} className="size-4" />}
                  </Button>
                </ProjectSectionMenu>
              </TooltipTrigger>
              <TooltipContent side="right" sideOffset={4}>
                More
              </TooltipContent>
            </Tooltip>
          ) : null}
          {onNewLocalChat ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="none"
                  size="none"
                  className={cn(RAIL_ICON_BUTTON_CLASS, !isConnected && "cursor-not-allowed opacity-50")}
                  disabled={!isConnected}
                  pending={newChatPending}
                  onClick={(event) => {
                    event.stopPropagation()
                    handleNewLocalChat(localPath)
                  }}
                  aria-label="New session in this project"
                >
                  <WorkspaceIcon name="plus" className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right" sideOffset={4}>
                {!isConnected ? `Start ${APP_NAME} to connect` : "New session"}
              </TooltipContent>
            </Tooltip>
          ) : null}
        </div>
      )}
    </div>
  )

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "group/section mb-1",
        isDragging && "opacity-50 shadow-lg z-50 relative"
      )}
    >
      {header}

      {onSetInstructions ? (
        <InstructionsDialog
          open={instructionsOpen}
          onOpenChange={handleInstructionsOpenChange}
          title={label}
          description="Conventions for this project. Every session that can write it — including a session from another project that mentions it — is told these."
          initialValue={group.instructions ?? ""}
          onSave={handleSaveInstructions}
        />
      ) : null}

      {onSetHarness ? (
        <HarnessDialog
          open={harnessOpen}
          onOpenChange={handleHarnessOpenChange}
          title={label}
          profile={harnessOf(group)}
          onSave={handleSaveHarness}
        />
      ) : null}

      <AnimatePresence initial={false}>
        {!collapsedSections.has(groupKey) && (isEmptyProject ? Boolean(onNewLocalChat) : group.previewChats.length > 0 || hasMore) && (
          <div key="project-rows" className="flex flex-col">
            {isEmptyProject && onNewLocalChat ? (
              <EmptyProjectChatButton
                localPath={localPath}
                onNewLocalChat={handleNewLocalChat}
                isConnected={isConnected}
                pending={newChatPending}
              />
            ) : (
              <>
                {group.previewChats.map((chat, index) => (
                  <MotionReveal
                    key={chat._id}
                    index={index}
                    count={cascadeCount}
                    step={MOTION_DURATION.staggerRow}
                    y={-8}
                  >
                    {renderChatRow(chat)}
                  </MotionReveal>
                ))}
                {hasMore && isExpanded ? (
                  <button
                    onClick={() => onToggleExpandedGroup(groupKey)}
                    type="button"
                    className={cn(RAIL_CHIP_CLASS, "ml-[29px] mt-0.5 self-start")}
                  >
                    Show less
                  </button>
                ) : null}
                {isExpanded ? group.olderChats.map((chat, index) => (
                  <MotionReveal
                    key={chat._id}
                    index={group.previewChats.length + index}
                    count={cascadeCount}
                    step={MOTION_DURATION.staggerRow}
                    y={-8}
                  >
                    {renderChatRow(chat)}
                  </MotionReveal>
                )) : null}
                {hasMore && !isExpanded ? (
                  <button
                    onClick={() => onToggleExpandedGroup(groupKey)}
                    type="button"
                    className={cn(RAIL_CHIP_CLASS, "ml-[29px] mt-0.5 self-start")}
                  >
                    Show more
                  </button>
                ) : null}
              </>
            )}
          </div>
        )}
      </AnimatePresence>
    </div>
  )
})

function SectionHeading({ label, pending }: { label: string; pending: boolean }) {
  return (
    <div className={cn(RAIL_HEADING_CLASS, "flex items-center gap-1")} aria-busy={pending || undefined}>
      <span
        data-testid="sidebar-section-heading"
        className="min-w-0 flex-1 truncate"
      >
        {label}
      </span>
      {pending ? <Spinner /> : null}
    </div>
  )
}

const LocalProjectsSectionImpl = function LocalProjectsSection({
  projectGroups,
  heading,
  onReorderGroups,
  dom: domProp,
  ...groupProps
}: Props) {
  const dom = domProp ?? domAdapter
  const reorderPending = usePendingAction(REORDER_PROJECT_GROUPS_KEY) && Boolean(onReorderGroups)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 2 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor)
  )

  const groupIds = useMemo(
    () => projectGroups.map((g) => g.groupKey),
    [projectGroups]
  )

  const collisionDetection = useMemo<CollisionDetection>(() => (args) => {
    const overId = getProjectGroupReorderPreviewTargetId({
      activeId: String(args.active.id),
      groupIds,
      collisionRect: args.collisionRect,
      droppableRects: args.droppableRects,
    })

    if (!overId) {
      return closestCenter(args)
    }

    const overContainer = args.droppableContainers.find(
      (container) => container.id === overId
    )

    if (!overContainer) {
      return closestCenter(args)
    }

    return [
      {
        id: overContainer.id,
        data: {
          droppableContainer: overContainer,
          value: 0,
        },
      },
    ]
  }, [groupIds])

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event

    if (over && active.id !== over.id && onReorderGroups) {
      const oldIndex = groupIds.indexOf(String(active.id))
      const newIndex = groupIds.indexOf(String(over.id))
      if (oldIndex !== -1 && newIndex !== -1) {
        const newOrder = arrayMove(groupIds, oldIndex, newIndex)
        runPendingAction(REORDER_PROJECT_GROUPS_KEY, () => onReorderGroups(newOrder))
      }
    }
  }

  return (
    <>
      {heading && projectGroups.length > 0 ? <SectionHeading label={heading} pending={reorderPending} /> : null}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={groupIds} strategy={verticalListSortingStrategy} disabled={reorderPending}>
          {projectGroups.map((group) => (
            <SortableProjectGroup key={group.groupKey} group={group} dom={dom} {...groupProps} />
          ))}
        </SortableContext>
      </DndContext>
    </>
  )
}

export const LocalProjectsSection = memo(LocalProjectsSectionImpl)
