import { useCallback, useRef, type KeyboardEvent, type FormEvent, type ReactNode } from "react"
import { errorMessage } from "#shared/errors.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { Textarea } from "#client/components/ui/textarea.tsx"
import { RAIL_PRIMARY_TONE } from "#client/app/rail/railButton.ts"
import { cn } from "#client/lib/utils.ts"
import { createScopedStore } from "#client/lib/createScopedStore.tsx"
import { canFormStack, STACK_NEEDS_PROJECTS_MESSAGE } from "#shared/stacks.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { stackPanelSaveKey } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"

export interface StackDraft {
  stackId: string | null
  title: string
  instructions: string
  baseTitle: string
  baseInstructions: string
  baseProjectIds: readonly string[]
  projectIds: readonly string[]
}

interface StackCreatePanelProps {
  stackId: string | null
  initialTitle?: string
  initialProjectIds?: string[]
  initialInstructions?: string
  projects: Array<{ id: string; title: string }>
  onSubmit: (draft: StackDraft) => Promise<void>
  onCancel: () => void
}

interface StackCreatePanelInit {
  initialTitle: string
  initialInstructions: string
  initialSelectedIds: Set<string>
  titleAtOpen: ReadonlyMap<string, string>
}

interface StackCreatePanelState {
  title: string
  instructions: string
  selectedIds: Set<string>
  baseTitle: string
  baseInstructions: string
  baseProjectIds: readonly string[]
  titleAtOpen: ReadonlyMap<string, string>
  error: string | null
  setError: (error: string | null) => void
  setTitle: (title: string) => void
  setInstructions: (instructions: string) => void
  setSelectedIds: (updater: (prev: Set<string>) => Set<string>) => void
}

const stackCreatePanelStore = createScopedStore<
  StackCreatePanelInit,
  StackCreatePanelState
>("StackCreatePanel", (init) => (set) => ({
  title: init.initialTitle,
  instructions: init.initialInstructions,
  selectedIds: init.initialSelectedIds,
  baseTitle: init.initialTitle,
  baseInstructions: init.initialInstructions,
  baseProjectIds: [...init.initialSelectedIds],
  titleAtOpen: init.titleAtOpen,
  error: null,
  setError: (error) => set({ error }),
  setTitle: (title) => set({ title }),
  setInstructions: (instructions) => set({ instructions }),
  setSelectedIds: (updater) =>
    set((state) => ({ selectedIds: updater(state.selectedIds) })),
}))

function StackCreatePanelInner({
  stackId,
  projects,
  onSubmit,
  onCancel,
}: Pick<StackCreatePanelProps, "stackId" | "projects" | "onSubmit" | "onCancel">): ReactNode {
  const chipContainerRef = useRef<HTMLDivElement>(null)

  const title = stackCreatePanelStore.useScopedStore((s) => s.title)
  const instructions = stackCreatePanelStore.useScopedStore((s) => s.instructions)
  const selectedIds = stackCreatePanelStore.useScopedStore((s) => s.selectedIds)
  const setTitle = stackCreatePanelStore.useScopedStore((s) => s.setTitle)
  const setInstructions = stackCreatePanelStore.useScopedStore((s) => s.setInstructions)
  const setSelectedIds = stackCreatePanelStore.useScopedStore((s) => s.setSelectedIds)
  const baseTitle = stackCreatePanelStore.useScopedStore((s) => s.baseTitle)
  const baseInstructions = stackCreatePanelStore.useScopedStore((s) => s.baseInstructions)
  const baseProjectIds = stackCreatePanelStore.useScopedStore((s) => s.baseProjectIds)
  const titleAtOpen = stackCreatePanelStore.useScopedStore((s) => s.titleAtOpen)
  const error = stackCreatePanelStore.useScopedStore((s) => s.error)
  const setError = stackCreatePanelStore.useScopedStore((s) => s.setError)

  const saveKey = stackPanelSaveKey(stackId)
  const saving = usePendingAction(saveKey)
  const unavailable = [...selectedIds]
    .filter((id) => !projects.some((project) => project.id === id))
    .map((id) => ({ id, title: `${titleAtOpen.get(id) ?? "Project"} (unavailable)` }))
  const chips = [...projects, ...unavailable]
  const hasEnoughProjects = canFormStack(projects.length)
  const isSaveDisabled =
    !hasEnoughProjects || title.trim() === "" || !canFormStack(selectedIds.size)

  const toggleProject = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }, [setSelectedIds])

  const submit = useCallback(() => {
    if (isSaveDisabled) return
    const draft: StackDraft = { stackId, title: title.trim(), instructions: instructions.trim(), baseTitle, baseInstructions, baseProjectIds, projectIds: [...selectedIds] }
    runPendingAction(saveKey, async () => {
      setError(null)
      try {
        await onSubmit(draft)
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })
  }, [isSaveDisabled, saveKey, stackId, title, instructions, baseTitle, baseInstructions, baseProjectIds, selectedIds, setError, onSubmit])

  const handleFormSubmit = useCallback((e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    submit()
  }, [submit])

  const handleEscapeKey = useCallback(
    (e: KeyboardEvent<HTMLFormElement>) => {
      if (e.key === "Escape") {
        e.preventDefault()
        onCancel()
      }
    },
    [onCancel]
  )

  const handleTitleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Escape") {
        onCancel()
      }
    },
    [onCancel]
  )

  const handleChipKeyDown = useCallback(
    (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        submit()
      } else if (e.key === "ArrowRight") {
        const chips = chipContainerRef.current?.querySelectorAll("button")
        if (chips) {
          chips[index + 1]?.focus()
        }
      } else if (e.key === "ArrowLeft") {
        const chips = chipContainerRef.current?.querySelectorAll("button")
        if (chips) {
          chips[index - 1]?.focus()
        }
      }
    },
    [submit]
  )

  return (
    <form
      onSubmit={handleFormSubmit}
      onKeyDown={handleEscapeKey}
      aria-busy={saving || undefined}
      className="my-1.5 flex flex-col gap-2.5 rounded-[14px] border border-border bg-background p-3"
    >
      <Input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={handleTitleKeyDown}
        placeholder="Stack name"
        aria-label="Stack name"
        autoFocus
        notLoginCredential
        className="px-2.5 py-2"
      />

      <div ref={chipContainerRef} className="flex flex-wrap gap-1.5">
        {chips.map((project, index) => {
          const isSelected = selectedIds.has(project.id)
          return (
            <button
              key={project.id}
              type="button"
              onClick={() => toggleProject(project.id)}
              onKeyDown={(e) => handleChipKeyDown(e, index)}
              aria-pressed={isSelected}
              className={cn(
                "inline-flex min-h-7 max-w-full items-center rounded-[9px] border px-2.5 text-13 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand",
                isSelected
                  ? cn("border-primary", RAIL_PRIMARY_TONE)
                  : "border-pill-border text-rail-text hover:bg-hover"
              )}
            >
              <span className="truncate">{project.title}</span>
            </button>
          )
        })}
      </div>

      <Textarea
        value={instructions}
        onChange={(e) => setInstructions(e.target.value)}
        placeholder="How these projects relate (optional) — e.g. api is upstream of web; regenerate the client after a schema change"
        aria-label="Stack instructions"
        rows={3}
        className="resize-none"
      />

      {error ? <p role="alert" className="break-words text-13 text-destructive-text">{error}</p> : null}

      {!hasEnoughProjects && (
        <p className="text-13 text-muted-foreground">
          {STACK_NEEDS_PROJECTS_MESSAGE}
        </p>
      )}

      <div className="flex flex-wrap gap-1.5">
        <Button
          type="submit"
          size="sm"
          disabled={isSaveDisabled}
          pending={saving}
        >
          Save
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}

export function StackCreatePanel({
  stackId,
  initialTitle,
  initialInstructions,
  initialProjectIds,
  projects,
  onSubmit,
  onCancel,
}: StackCreatePanelProps): ReactNode {
  return (
    <stackCreatePanelStore.Provider
      init={{
        initialTitle: initialTitle ?? "",
        initialInstructions: initialInstructions ?? "",
        initialSelectedIds: new Set(initialProjectIds ?? []),
        titleAtOpen: new Map(projects.map((project) => [project.id, project.title])),
      }}
    >
      <StackCreatePanelInner stackId={stackId} projects={projects} onSubmit={onSubmit} onCancel={onCancel} />
    </stackCreatePanelStore.Provider>
  )
}
