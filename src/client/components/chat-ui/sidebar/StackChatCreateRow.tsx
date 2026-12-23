import {
  useCallback,
  useId,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { Button } from "#client/components/ui/button.tsx"
import { DialogOverlay, DialogTitle } from "#client/components/ui/dialog.tsx"
import { TruncatedText } from "#client/components/ui/truncated-text.tsx"
import { cn } from "#client/lib/utils.ts"
import { useIsMobile } from "#client/hooks/useIsMobile.ts"
import type { GitWorktree, StackSummary } from "#shared/types.ts"
import { stackChatCreateRowStore } from "#client/components/chat-ui/sidebar/StackChatCreateRow.store.ts"
import { runPendingAction } from "#client/stores/pendingActionsStore.ts"
import { createStackChatKey } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"
import { stackMembers } from "#client/components/chat-ui/sidebar/stackMembers.ts"

interface StackChatCreateRowProps {
  stack: StackSummary
  projects: Array<{ id: string; title: string; worktrees: GitWorktree[] }>
  onCreate: (args: {
    primaryProjectId: string
    stackBindings: Array<{ projectId: string; worktreePath: string; role: "primary" | "additional" }>
  }) => Promise<void>
  onCancel: () => void
}

type StackChatProject = StackChatCreateRowProps["projects"][number]

interface StackChatMember {
  project: StackChatProject
  defaultWorktreePath: string
}

function toMember(project: StackChatProject): StackChatMember {
  const primary = project.worktrees.find((worktree) => worktree.isPrimary) ?? project.worktrees[0]
  return { project, defaultWorktreePath: primary?.path ?? "" }
}

function StackChatCreateRowInner({
  stack,
  members,
  onCreate,
  onCancel,
}: Pick<StackChatCreateRowProps, "stack" | "onCreate" | "onCancel"> & { members: StackChatMember[] }): ReactNode {
  const isMobile = useIsMobile(640)
  const errorId = useId()

  const selectedWorktrees = stackChatCreateRowStore.useScopedStore((s) => s.selectedWorktrees)
  const primaryProjectId = stackChatCreateRowStore.useScopedStore((s) => s.primaryProjectId)
  const isSubmitting = stackChatCreateRowStore.useScopedStore((s) => s.isSubmitting)
  const errorMessage = stackChatCreateRowStore.useScopedStore((s) => s.errorMessage)
  const selectWorktree = stackChatCreateRowStore.useScopedStore((s) => s.selectWorktree)
  const setPrimaryProjectId = stackChatCreateRowStore.useScopedStore((s) => s.setPrimaryProjectId)
  const setIsSubmitting = stackChatCreateRowStore.useScopedStore((s) => s.setIsSubmitting)
  const setErrorMessage = stackChatCreateRowStore.useScopedStore((s) => s.setErrorMessage)

  const isSingleProject = members.length <= 1

  const worktreePathOf = useCallback(
    (member: StackChatMember) => selectedWorktrees.get(member.project.id) ?? member.defaultWorktreePath,
    [selectedWorktrees],
  )

  const submit = useCallback(
    async () => {
      setErrorMessage(null)
      setIsSubmitting(true)
      try {
        const stackBindings = members.map((member) => {
          const role: "primary" | "additional" = member.project.id === primaryProjectId ? "primary" : "additional"
          return {
            projectId: member.project.id,
            worktreePath: worktreePathOf(member),
            role,
          }
        })
        await onCreate({ primaryProjectId, stackBindings })
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Could not create chat. Try again.")
        setIsSubmitting(false)
      }
    },
    [members, worktreePathOf, primaryProjectId, onCreate, setErrorMessage, setIsSubmitting]
  )

  const handleSubmit = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault()
      if (isSubmitting) return
      runPendingAction(createStackChatKey(stack.id), submit)
    },
    [isSubmitting, stack.id, submit]
  )

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLFormElement>) => {
      if (e.key === "Escape" && !isSubmitting) {
        e.preventDefault()
        onCancel()
      }
    },
    [onCancel, isSubmitting]
  )

  const body = (
    <form
      onSubmit={handleSubmit}
      onKeyDown={handleKeyDown}
      aria-busy={isSubmitting}
      aria-describedby={errorMessage ? errorId : undefined}
      className={cn(
        "flex flex-col gap-3",
        !isMobile && "rounded-[14px] border border-border bg-background p-3"
      )}
    >
      <fieldset disabled={isSubmitting} className="contents">
        <ul className="flex flex-col gap-3">
          {members.map((member) => {
            const { project } = member
            const selectedPath = worktreePathOf(member)
            const isPrimary = project.id === primaryProjectId
            const onlyOneWorktree = project.worktrees.length <= 1

            return (
              <li key={project.id} className="flex flex-col gap-1.5 min-w-0">
                <div className="flex items-baseline justify-between gap-2 min-w-0">
                  <TruncatedText
                    inline
                    className="min-w-0 text-sm font-[550] leading-snug text-foreground"
                    tooltip={project.title}
                  >
                    {project.title}
                  </TruncatedText>
                  {!isSingleProject && (
                    <label className="inline-flex shrink-0 cursor-pointer select-none items-center gap-1.5 text-13 text-muted-foreground">
                      <input
                        type="radio"
                        name="primaryProject"
                        value={project.id}
                        checked={isPrimary}
                        onChange={() => setPrimaryProjectId(project.id)}
                        aria-label={`Set ${project.title} as primary`}
                        className="accent-foreground"
                      />
                      <span className={isPrimary ? "text-foreground" : undefined}>Primary</span>
                    </label>
                  )}
                </div>

                <select
                  value={selectedPath}
                  onChange={(e) => selectWorktree(project.id, e.target.value)}
                  disabled={onlyOneWorktree}
                  className="w-full truncate rounded-[9px] border border-input bg-background px-2.5 py-2 font-mono text-13 tabular-nums text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-70"
                  aria-label={`Worktree for ${project.title}`}
                >
                  {project.worktrees.map((wt) => (
                    <option key={wt.path} value={wt.path}>
                      {wt.branch}
                    </option>
                  ))}
                </select>
              </li>
            )
          })}
        </ul>

        {errorMessage && (
          <p
            id={errorId}
            role="alert"
            className="break-words text-13 leading-snug text-destructive-text"
          >
            {errorMessage}
          </p>
        )}

        <div className="flex flex-wrap gap-1.5">
          <Button type="submit" size="sm" pending={isSubmitting}>
            {isSubmitting ? "Creating…" : "Create Chat"}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
        </div>
      </fieldset>
    </form>
  )

  if (!isMobile) return body

  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(o) => {
        if (!o && !isSubmitting) onCancel()
      }}
    >
      <DialogPrimitive.Portal>
        <DialogOverlay />
        <DialogPrimitive.Content
          aria-label={`Create chat in ${stack.title}`}
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 flex flex-col gap-3 rounded-t-[18px] border-t border-border bg-card px-[18px] pt-5 shadow-dialog",
            "pb-[max(env(safe-area-inset-bottom),16px)]",
            "max-h-[85dvh] overflow-y-auto",
            "data-[state=open]:animate-in data-[state=closed]:animate-out",
            "data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
            "motion-reduce:data-[state=open]:animate-none motion-reduce:data-[state=closed]:animate-none"
          )}
        >
          <div className="mx-auto mb-1 h-1 w-9 rounded-full bg-border" aria-hidden />
          <DialogTitle className="pr-0">
            New chat in {stack.title}
          </DialogTitle>
          {body}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

export function StackChatCreateRow({
  stack,
  projects,
  onCreate,
  onCancel,
}: StackChatCreateRowProps): ReactNode {
  const members = stackMembers(stack, projects).map(toMember)

  const initialSelectedWorktrees = new Map(members.map((member) => [member.project.id, member.defaultWorktreePath]))
  const initialPrimaryProjectId = members[0]?.project.id ?? ""

  return (
    <stackChatCreateRowStore.Provider
      init={{ initialPrimaryProjectId, initialSelectedWorktrees }}
    >
      <StackChatCreateRowInner stack={stack} members={members} onCreate={onCreate} onCancel={onCancel} />
    </stackChatCreateRowStore.Provider>
  )
}
