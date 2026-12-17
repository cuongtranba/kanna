import {
  useCallback,
  useId,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { Button } from "#client/components/ui/button.tsx"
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
        !isMobile && "px-3 py-3 border border-border rounded-lg bg-card"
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
                    className="text-15 font-semibold leading-snug min-w-0"
                    tooltip={project.title}
                  >
                    {project.title}
                  </TruncatedText>
                  {!isSingleProject && (
                    <label className="shrink-0 inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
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
                  className="w-full text-13 font-mono tabular-nums border border-border rounded-md px-2 py-1.5 bg-background text-foreground truncate disabled:opacity-70 disabled:cursor-not-allowed"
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
            className="text-xs leading-snug text-destructive"
          >
            {errorMessage}
          </p>
        )}

        <div className="flex gap-2">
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
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-overlay/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 motion-reduce:animate-none" />
        <DialogPrimitive.Content
          aria-label={`Create chat in ${stack.title}`}
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 flex flex-col gap-3 rounded-t-2xl border-t border-border bg-card px-4 pt-5",
            "pb-[max(env(safe-area-inset-bottom),16px)]",
            "max-h-[85dvh] overflow-y-auto",
            "data-[state=open]:animate-in data-[state=closed]:animate-out",
            "data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
            "motion-reduce:data-[state=open]:animate-none motion-reduce:data-[state=closed]:animate-none"
          )}
        >
          <div className="mx-auto mb-1 h-1 w-9 rounded-full bg-border" aria-hidden />
          <DialogPrimitive.Title className="text-15 font-semibold leading-snug">
            New chat in {stack.title}
          </DialogPrimitive.Title>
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
