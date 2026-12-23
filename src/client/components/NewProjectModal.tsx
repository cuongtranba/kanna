import { useEffect, useRef } from "react"
import { DEFAULT_NEW_PROJECT_ROOT } from "#shared/branding.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import { TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import { Button } from "#client/components/ui/button.tsx"
import {
  Dialog,
  DialogContent,
  DialogBody,
  DialogDescription,
  DialogTitle,
  DialogTitleRow,
} from "#client/components/ui/dialog.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { Input } from "#client/components/ui/input.tsx"
import {
  useNewProjectModalStore,
  useNewProjectTab,
  useNewProjectName,
  useNewProjectExistingPath,
  useNewProjectSubmitRefused,
  type NewProjectModalTab,
} from "#client/stores/newProjectModalStore.ts"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import { cn } from "#client/lib/utils.ts"
import type { ProjectRequest } from "#client/lib/projectRequest.ts"

const SUBMIT_REFUSAL: Record<NewProjectModalTab, string> = {
  new: "Name the project with at least one letter or number.",
  existing: "Enter the path of the folder to add.",
}

export const NEW_PROJECT_FOCUS_IDENTITY = "new-project"

export interface NewProjectModalPorts {
  timer?: TimerPort
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (project: ProjectRequest) => void
  ports?: NewProjectModalPorts
}

function toKebab(str: string): string {
  return str
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
}

export function NewProjectModal({ open, onOpenChange, onConfirm, ports = {} }: Props) {
  const timer = ports.timer ?? timerAdapter
  const tab = useNewProjectTab()
  const name = useNewProjectName()
  const existingPath = useNewProjectExistingPath()
  const submitRefused = useNewProjectSubmitRefused()
  const refuseSubmit = useNewProjectModalStore((state) => state.refuseSubmit)
  const setTab = useNewProjectModalStore((state) => state.setTab)
  const setName = useNewProjectModalStore((state) => state.setName)
  const setExistingPath = useNewProjectModalStore((state) => state.setExistingPath)
  const resetForOpen = useNewProjectModalStore((state) => state.resetForOpen)
  const inputRef = useRef<HTMLInputElement>(null)
  const existingInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      resetForOpen()
      timer.setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [open, resetForOpen, timer])

  useEffect(() => {
    if (open) {
      timer.setTimeout(() => {
        if (tab === "new") inputRef.current?.focus()
        else existingInputRef.current?.focus()
      }, 0)
    }
  }, [tab, open, timer])

  const kebab = toKebab(name)
  const newPath = kebab ? `${DEFAULT_NEW_PROJECT_ROOT}/${kebab}` : ""
  const trimmedExisting = existingPath.trim()

  const canSubmit = tab === "new" ? Boolean(kebab) : Boolean(trimmedExisting)

  const handleSubmit = () => {
    if (!canSubmit) {
      refuseSubmit()
      if (tab === "new") inputRef.current?.focus()
      else existingInputRef.current?.focus()
      return
    }
    if (tab === "new") {
      onConfirm({ mode: "new", localPath: newPath, title: name.trim() })
    } else {
      const folderName = fileNameOfPath(trimmedExisting)
      onConfirm({ mode: "existing", localPath: trimmedExisting, title: folderName })
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent backdropBlur="dim-layer" size="md" focusIdentity={NEW_PROJECT_FOCUS_IDENTITY}>
        <DialogBody>
          <DialogTitleRow>
            <DialogTitle>New project</DialogTitle>
          </DialogTitleRow>

          <DialogDescription className="my-[14px] leading-[1.65]">
            {tab === "new" ? `Creates a new folder in ${DEFAULT_NEW_PROJECT_ROOT}. ` : "Adds a folder that is already on this computer. "}
            <button
              type="button"
              onClick={() => setTab(tab === "new" ? "existing" : "new")}
              className="rounded-[4px] text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-brand"
            >
              {tab === "new" ? "Use an existing folder" : "Create a new folder instead"}
            </button>
          </DialogDescription>

          {tab === "new" ? (
            <label className="flex flex-col gap-3 text-sm leading-[1.45] text-foreground">
              Project name
              <Input
                ref={inputRef}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSubmit()
                  if (e.key === "Escape") onOpenChange(false)
                }}
                placeholder="my-project"
                aria-invalid={submitRefused || undefined}
                aria-describedby={submitRefused ? "new-project-refusal" : undefined}
              />
              {newPath && (
                <span className="text-xs text-muted-foreground font-mono">
                  {newPath}
                </span>
              )}
            </label>
          ) : (
            <label className="flex flex-col gap-3 text-sm leading-[1.45] text-foreground">
              Folder path
              <Input
                ref={existingInputRef}
                type="text"
                value={existingPath}
                onChange={(e) => setExistingPath(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSubmit()
                  if (e.key === "Escape") onOpenChange(false)
                }}
                placeholder="~/Projects/my-app"
                aria-invalid={submitRefused || undefined}
                aria-describedby={submitRefused ? "new-project-refusal" : undefined}
              />
              <span className="text-xs text-muted-foreground">
                The folder will be created if it doesn't exist.
              </span>
            </label>
          )}
          <small id="new-project-refusal" role="alert" className="block text-sm text-destructive-text empty:hidden">
            {submitRefused ? SUBMIT_REFUSAL[tab] : ""}
          </small>
        </DialogBody>
        <Button className={cn(TOUCH_HIT_AREA, "h-auto w-full justify-start leading-[1.45] max-md:min-h-0")} onClick={handleSubmit}>
          <WorkspaceIcon name="plus" />
          Create project
        </Button>
      </DialogContent>
    </Dialog>
  )
}
