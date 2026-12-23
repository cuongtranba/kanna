import { useCallback, type ReactNode } from "react"
import { WorkflowsPageViewStore } from "#client/app/WorkflowsPage.store.ts"
import { useNavigate, useOutletContext } from "react-router-dom"
import { ArrowLeft, Loader2, Workflow } from "lucide-react"
import { WORKSPACE_HEADER_BUTTON_CLASS, type WorkspaceCrumb, type WorkspaceNavigate } from "#client/components/workspace/WorkspaceHeader.tsx"
import { PAGE_NOTE_CLASS, PageTopBar, automationsCrumb } from "#client/app/PageHeader.tsx"
import { useShallow } from "zustand/react/shallow"
import type { KannaState } from "#client/app/useKannaState.ts"
import { useWorkflowsStore, selectRuns } from "#client/stores/workflowsStore.ts"
import { WorkflowsSection, WorkflowRunDetail, isAgentLive } from "#client/app/WorkflowsSection.tsx"
import { useWorkflowRunSelection } from "#client/app/useWorkflowRunSelection.ts"
import { WorkflowRunSelectionStore } from "#client/app/WorkflowRunSelection.store.ts"
import { WorkflowAgentTranscriptPanel } from "#client/app/WorkflowAgentTranscriptPanel.tsx"
import { cn } from "#client/lib/utils.ts"
import type { WorkflowRun, WorkflowRunSummary } from "#shared/workflow-types.ts"
import type { TranscriptEntry } from "#shared/types.ts"
import { chatPath } from "#client/lib/paneTree/index.ts"

function workflowCrumbs(navigate: WorkspaceNavigate): readonly WorkspaceCrumb[] {
  return [automationsCrumb(navigate), { label: "Workflows" }]
}

export interface WorkflowsPageViewProps {
  runs: WorkflowRunSummary[]
  getRunDetail: (runId: string) => Promise<WorkflowRun | null>
  getAgentTranscript: (runId: string, agentId: string) => Promise<TranscriptEntry[]>
  onBackToChat?: () => void
}

function WorkflowsPageViewInner({ runs, getRunDetail, getAgentTranscript, onBackToChat }: WorkflowsPageViewProps) {
  const selectedAgentId = WorkflowsPageViewStore.useScopedStore((s) => s.selectedAgentId)
  const setSelectedAgentId = WorkflowsPageViewStore.useScopedStore((s) => s.setSelectedAgentId)
  const { selection, selectedRunId, selectRun, clearSelection } = useWorkflowRunSelection(runs, getRunDetail, selectedAgentId)

  const handleSelectRun = useCallback((runId: string) => {
    setSelectedAgentId(null)
    selectRun(runId)
  }, [selectRun, setSelectedAgentId])

  const handleClearSelection = useCallback(() => {
    clearSelection()
    setSelectedAgentId(null)
  }, [clearSelection, setSelectedAgentId])

  const runObj = selection.kind === "loaded" ? selection.run : null
  const selectedAgent =
    selectedAgentId !== null && runObj
      ? runObj.agents.find((a) => a.agentId === selectedAgentId)
      : undefined
  const hasSelection = selectedRunId !== null

  let detailContent: ReactNode
  if (selection.kind === "loading") {
    detailContent = (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-label="Loading" />
        Loading run…
      </div>
    )
  } else if (selection.kind === "failed") {
    detailContent = <WorkflowDetailPlaceholder text="Couldn't load this run. Select it again to retry." />
  } else if (selection.kind === "not-found") {
    detailContent = <WorkflowDetailPlaceholder text="Run not found or no longer available." />
  } else if (selectedAgent?.agentId !== undefined && runObj) {
    detailContent = (
      <WorkflowAgentTranscriptPanel
        key={selectedAgentId ?? ""}
        runId={runObj.runId}
        agentId={selectedAgent.agentId}
        agentLabel={selectedAgent.label}
        promptPreview={selectedAgent.promptPreview}
        agentIsRunning={isAgentLive(selectedAgent.state)}
        onClose={() => setSelectedAgentId(null)}
        getTranscript={getAgentTranscript}
      />
    )
  } else if (runObj) {
    detailContent = (
      <WorkflowRunDetail
        run={runObj}
        title={runObj.workflowName ?? runObj.runId}
        onSelectAgent={(agentId) => setSelectedAgentId(agentId)}
      />
    )
  } else {
    detailContent = <WorkflowDetailPlaceholder text="Select a run to view its phases and agents." />
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <PageTopBar
        trail={workflowCrumbs}
        trailing={
          <>
            {runs.length > 0 ? (
              <span className="shrink-0 text-13 tabular-nums text-muted-foreground">
                {runs.length} {runs.length === 1 ? "run" : "runs"}
              </span>
            ) : null}
            {onBackToChat ? (
              <button type="button" aria-label="Back to chat" className={cn(WORKSPACE_HEADER_BUTTON_CLASS, "shrink-0")} onClick={onBackToChat}>
                <ArrowLeft aria-hidden strokeWidth={1.7} className="size-[18px] shrink-0" />
                <span className="min-w-0 truncate max-roomy:sr-only">Back to chat</span>
              </button>
            ) : null}
          </>
        }
      />
      <h1 className="sr-only">Workflows</h1>
      <div className="flex min-h-0 flex-1 overflow-hidden border-t border-border">
        <div
          className={cn(
            "w-full shrink-0 overflow-auto p-3 md:w-80 md:border-r md:border-border",
            hasSelection && "hidden md:block",
          )}
        >
          <WorkflowsSection
            runs={runs}
            selectedRunId={selectedRunId}
            onSelectRun={handleSelectRun}
          />
        </div>
        <div
          className={cn(
            "min-w-0 flex-1 overflow-auto px-4 py-4 md:px-6",
            !hasSelection && "hidden md:block",
          )}
        >
          {hasSelection ? (
            <button
              type="button"
              onClick={handleClearSelection}
              aria-label="Back to runs"
              className="mb-3 inline-flex items-center gap-1.5 rounded-[9px] px-[10px] py-2 text-13 text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand md:hidden"
            >
              <ArrowLeft className="size-3.5" aria-hidden />
              All runs
            </button>
          ) : null}
          {detailContent}
        </div>
      </div>
    </div>
  )
}

export function WorkflowsPageView(props: WorkflowsPageViewProps) {
  return (
    <WorkflowRunSelectionStore.Provider init={undefined}>
      <WorkflowsPageViewStore.Provider init={undefined}>
        <WorkflowsPageViewInner {...props} />
      </WorkflowsPageViewStore.Provider>
    </WorkflowRunSelectionStore.Provider>
  )
}

function WorkflowDetailPlaceholder({ text }: { text: string }) {
  return (
    <div className="flex h-full items-center justify-center">
      <div className="flex flex-col items-center gap-3 rounded-[14px] border border-dashed border-card-border px-8 py-10 text-center">
        <div className="grid size-9 place-items-center rounded-[11px] bg-chip text-muted-foreground">
          <Workflow className="size-[18px]" strokeWidth={1.7} aria-hidden />
        </div>
        <p className={PAGE_NOTE_CLASS}>{text}</p>
      </div>
    </div>
  )
}


export function WorkflowsPage({ chatId }: { chatId?: string }) {
  const state = useOutletContext<KannaState>()
  const navigate = useNavigate()
  const runs = useWorkflowsStore(useShallow(selectRuns(chatId ?? "")))

  const getRunDetail = useCallback(async (runId: string): Promise<WorkflowRun | null> => {
    if (!chatId) return null
    return state.socket.command({ type: "workflows.getRun", chatId, runId })
  }, [chatId, state.socket])

  const getAgentTranscript = useCallback(async (runId: string, agentId: string): Promise<TranscriptEntry[]> => {
    if (!chatId) return []
    return state.socket.command({ type: "workflows.getAgentTranscript", chatId, runId, agentId })
  }, [chatId, state.socket])

  const handleBackToChat = useCallback(() => {
    if (!chatId) return
    navigate(chatPath(chatId))
  }, [chatId, navigate])

  if (!chatId) {
    return (
      <div className="flex h-full min-h-0 flex-col bg-background">
        <PageTopBar trail={workflowCrumbs} />
        <div className={cn(PAGE_NOTE_CLASS, "flex flex-1 items-center justify-center px-6")}>
          Open a chat to view its workflows.
        </div>
      </div>
    )
  }

  return (
    <WorkflowsPageView
      runs={runs}
      getRunDetail={getRunDetail}
      getAgentTranscript={getAgentTranscript}
      onBackToChat={handleBackToChat}
    />
  )
}
