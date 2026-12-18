import { useEffect, useRef } from "react"
import { DEFAULT_NEW_PROJECT_ROOT } from "../../shared/branding"
import type { TimerPort } from "../ports/timerPort"
import { timerAdapter } from "../adapters/timer.adapter"
import { TOUCH_HIT_AREA } from "../app/ChatPage/detail/cardActions"
import { Button } from "./ui/button"
import {
  Dialog,
  DialogContent,
  DialogBody,
  DialogTitle,
  DialogTitleRow,
} from "./ui/dialog"
import { WorkspaceIcon } from "./workspace/WorkspaceIcon"
import { Input } from "./ui/input"
import { SegmentedControl } from "./ui/segmented-control"
import {
  useNewProjectModalStore,
  useNewProjectTab,
  useNewProjectName,
  useNewProjectExistingPath,
  type NewProjectModalTab,
} from "../stores/newProjectModalStore"
import { fileNameOfPath } from "../lib/pathUtils"
import { cn } from "../lib/utils"
import type { ProjectRequest } from "../lib/projectRequest"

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
    if (!canSubmit) return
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
      <DialogContent size="md">
        <DialogBody>
          <DialogTitleRow>
            <DialogTitle>New project</DialogTitle>
          </DialogTitleRow>

          <SegmentedControl
            value={tab}
            onValueChange={setTab}
            options={[
              { value: "new" satisfies NewProjectModalTab, label: "New Folder" },
              { value: "existing" satisfies NewProjectModalTab, label: "Existing Path" },
            ]}
            size="sm"
            className="my-[7px] w-full max-md:mb-[17px] max-md:mt-4"
            optionClassName="flex-1 justify-center max-md:px-3 max-md:py-1.5"
          />

          {tab === "new" ? (
            <label className="flex flex-col gap-[11px] text-sm leading-[1.45] text-foreground">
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
              />
              {newPath && (
                <span className="text-xs text-muted-foreground font-mono">
                  {newPath}
                </span>
              )}
            </label>
          ) : (
            <label className="flex flex-col gap-[11px] text-sm leading-[1.45] text-foreground">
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
              />
              <span className="text-xs text-muted-foreground">
                The folder will be created if it doesn't exist.
              </span>
            </label>
          )}
        </DialogBody>
        <Button className={cn(TOUCH_HIT_AREA, "w-full justify-start leading-[1.45] max-md:min-h-0")} onClick={handleSubmit} disabled={!canSubmit}>
          <WorkspaceIcon name="plus" />
          Create project
        </Button>
      </DialogContent>
    </Dialog>
  )
}
