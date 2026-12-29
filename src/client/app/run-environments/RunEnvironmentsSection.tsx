import { Cloud, Plus } from "lucide-react"
import { CLOUD_ENVIRONMENT_ID, ENVIRONMENT_NAMES, type RunEnvironmentPublic } from "#shared/run-environments/settings.ts"
import type { RunEnvironmentsState } from "#client/app/run-environments/useRunQuotas.ts"
import { useAppSettingsCrudHandlers } from "#client/app/appSettingsCrud.ts"
import { PAGE_NOTE_CLASS, PAGE_SECTION_TITLE_CLASS } from "#client/app/PageHeader.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "#client/components/ui/popover.tsx"
import { withCommandFeedback } from "#client/lib/commandFeedback.ts"
import { environmentDescription } from "#client/lib/runPresentation.ts"
import { cn } from "#client/lib/utils.ts"
import { selectRunEnvironments, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useRunEnvironmentsSectionStore } from "#client/stores/runEnvironmentsSectionStore.ts"
import { RunEnvironmentPage } from "#client/app/run-environments/RunEnvironmentPage.tsx"
import { RunEnvironmentsList } from "#client/app/run-environments/RunEnvironmentsList.tsx"

const ADD_KEY = "settings.runEnvironments.create"
const CLOUD_DESCRIPTION = environmentDescription({ kind: "cloud", folderPolicy: "worktree" })

const PAGE_INTRO: Readonly<Record<RunEnvironmentPublic["kind"], string>> = {
  local: "Local processes on this machine. Changes apply to the next run; work in progress is not interrupted.",
  cloud: "Runs on Anthropic's servers with the Claude account signed in to the Claude Code CLI. Changes apply to the next run; work in progress is not interrupted.",
}

function useOpenEnvironment(): RunEnvironmentPublic | undefined {
  const openId = useRunEnvironmentsSectionStore((state) => state.openEnvironmentId)
  return useAppSettingsStore((state) => selectRunEnvironments(state).find((environment) => environment.id === openId))
}

function AddEnvironmentMenu({ state }: { state: RunEnvironmentsState }) {
  const cloudAdded = useAppSettingsStore((store) => selectRunEnvironments(store).some((environment) => environment.id === CLOUD_ENVIRONMENT_ID))
  const { onCreate } = useAppSettingsCrudHandlers("runEnvironments", state)
  const adding = usePendingAction(ADD_KEY)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" pending={adding}>
          <Plus className="size-4" />
          Add environment
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-24px)] p-1.5">
        <PopoverClose asChild>
          <button
            type="button"
            disabled={cloudAdded}
            onClick={() => runPendingAction(ADD_KEY, () => withCommandFeedback(() => onCreate({ kind: "cloud" })))}
            className="flex w-full items-start gap-2.5 rounded-[9px] px-2.5 py-2 text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Cloud aria-hidden strokeWidth={1.7} className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0">
              <span className="block text-sm">{ENVIRONMENT_NAMES.cloud}</span>
              <span className="block text-13 text-muted-foreground">{cloudAdded ? "Already added." : CLOUD_DESCRIPTION}</span>
            </span>
          </button>
        </PopoverClose>
      </PopoverContent>
    </Popover>
  )
}

export function RunEnvironmentsHeader({ state }: { state: RunEnvironmentsState }) {
  const open = useOpenEnvironment()
  const showAllEnvironments = useRunEnvironmentsSectionStore((store) => store.showAllEnvironments)
  return (
    <div className="pb-6">
      <div className="flex min-h-[34px] flex-wrap items-center justify-between gap-[9px]">
        <h1 className={PAGE_SECTION_TITLE_CLASS}>{open?.name ?? "Run environments"}</h1>
        {open ? <Button variant="outline" size="sm" onClick={showAllEnvironments}>All environments</Button> : <AddEnvironmentMenu state={state} />}
      </div>
      <p className={cn(PAGE_NOTE_CLASS, "mt-1 max-w-[68ch]")}>
        {open
          ? PAGE_INTRO[open.kind]
          : "An environment is a place where agents run. Its slots set how many runs can work there at once, whichever provider they use. The rest wait in line."}
      </p>
    </div>
  )
}

export function RunEnvironmentsSection({ state }: { state: RunEnvironmentsState }) {
  const open = useOpenEnvironment()
  return open ? <RunEnvironmentPage key={open.id} environment={open} state={state} /> : <RunEnvironmentsList state={state} />
}
