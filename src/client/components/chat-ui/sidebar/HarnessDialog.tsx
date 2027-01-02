import { useCallback, type ReactNode } from "react"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogGhostButton, DialogHeader, DialogPrimaryButton, DialogTitle } from "#client/components/ui/dialog.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { SegmentedControl, type SegmentedOption } from "#client/components/ui/segmented-control.tsx"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "#client/components/ui/select.tsx"
import { Textarea } from "#client/components/ui/textarea.tsx"
import {
  HARNESS_DEFAULT_PROVIDERS,
  HARNESS_SECTIONS,
  type HarnessBoundary,
  type HarnessDefaultProvider,
  type HarnessIdentity,
  type HarnessNetwork,
  type HarnessProfile,
  type HarnessSection,
} from "#shared/harness-profile.ts"
import { getProviderCatalog } from "#shared/provider-model-types.ts"
import { harnessFromDraft, HARNESS_EFFORT_OPTIONS, loosensBoundary } from "#client/lib/harnessDraft.ts"
import { harnessDraftStore } from "#client/components/chat-ui/sidebar/HarnessDialog.store.ts"
import { Notice } from "#client/components/ui/notice.tsx"

interface HarnessDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  profile: HarnessProfile
  onSave: (profile: HarnessProfile) => void
}

const BOUNDARY_OPTIONS: SegmentedOption<HarnessBoundary>[] = [
  { value: "workspace", label: "Workspace" },
  { value: "full", label: "Full access" },
]

const BOUNDARY_EXPLANATION: Record<HarnessBoundary, string> = {
  workspace: "Agents write only inside this project, its worktrees and the other projects bound to the session, and shell commands run in a sandbox. Codex asks you before it steps outside.",
  full: "Agents can write anywhere on this machine and run any command, with no sandbox and no questions asked.",
}

const NETWORK_OPTIONS: SegmentedOption<HarnessNetwork>[] = [
  { value: "open", label: "Open" },
  { value: "allowlist", label: "Allowlist" },
]

const NETWORK_EXPLANATION: Record<HarnessNetwork, string> = {
  open: "Sandboxed commands can reach any host.",
  allowlist: "Claude reaches only the domains below. Codex cannot filter by domain, so its sandbox gets no network at all.",
}

const IDENTITY_OPTIONS: SegmentedOption<HarnessIdentity>[] = [
  { value: "coding", label: "Coding" },
  { value: "general", label: "General" },
]

const IDENTITY_EXPLANATION: Record<HarnessIdentity, string> = {
  coding: "Agents are told they are the Kanna coding agent working on a codebase.",
  general: "Agents get a neutral opening line, for projects that are not code.",
}

const SECTION_LABELS: Record<HarnessSection, string> = {
  genui: "Generative UI",
  mermaid: "Mermaid diagrams",
  workflow: "Workflow resume rule",
}

const ON_OFF_OPTIONS: SegmentedOption<"on" | "off">[] = [
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
]

const PROVIDER_LABELS: Record<HarnessDefaultProvider, string> = {
  claude: "Claude",
  codex: "Codex",
  antigravity: "Antigravity",
}

const NO_EFFORT = "inherit"

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }): ReactNode {
  return (
    <div className="space-y-1.5">
      <span className="block text-sm font-[550] text-foreground">{title}</span>
      {children}
      {hint ? <p className="break-words text-13 text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

function ProviderDefaultsRow({ provider }: { provider: HarnessDefaultProvider }): ReactNode {
  const row = harnessDraftStore.useScopedStore((s) => s.draft.providers[provider])
  const setProvider = harnessDraftStore.useScopedStore((s) => s.setProvider)
  const handleModel = useCallback(
    (event: { target: { value: string } }) => setProvider(provider, { model: event.target.value }),
    [provider, setProvider],
  )
  const handleEffort = useCallback(
    (value: string) => setProvider(provider, { effort: value === NO_EFFORT ? "" : value }),
    [provider, setProvider],
  )
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)_8rem] items-center gap-2">
      <span className="truncate text-sm text-muted-foreground">{PROVIDER_LABELS[provider]}</span>
      <Input
        aria-label={`${PROVIDER_LABELS[provider]} model`}
        placeholder={getProviderCatalog(provider).defaultModel}
        value={row.model}
        onChange={handleModel}
      />
      <Select value={row.effort === "" ? NO_EFFORT : row.effort} onValueChange={handleEffort}>
        <SelectTrigger aria-label={`${PROVIDER_LABELS[provider]} effort`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_EFFORT}>Default</SelectItem>
          {HARNESS_EFFORT_OPTIONS[provider].map((option) => (
            <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function HarnessDialogInner({ open, onOpenChange, title, profile, onSave }: HarnessDialogProps): ReactNode {
  const draft = harnessDraftStore.useScopedStore((s) => s.draft)
  const error = harnessDraftStore.useScopedStore((s) => s.error)
  const patch = harnessDraftStore.useScopedStore((s) => s.patch)
  const setSection = harnessDraftStore.useScopedStore((s) => s.setSection)
  const fail = harnessDraftStore.useScopedStore((s) => s.fail)
  const reset = harnessDraftStore.useScopedStore((s) => s.reset)

  const handleOpenChange = useCallback((next: boolean) => {
    if (next) reset(profile)
    onOpenChange(next)
  }, [onOpenChange, profile, reset])

  const handleSave = useCallback(() => {
    const result = harnessFromDraft(draft)
    if (!result.ok) {
      fail(result.error)
      return
    }
    onSave(result.profile)
    onOpenChange(false)
  }, [draft, fail, onOpenChange, onSave])

  const handleBoundary = useCallback((boundary: HarnessBoundary) => patch({ boundary }), [patch])
  const handleNetwork = useCallback((network: HarnessNetwork) => patch({ network }), [patch])
  const handleIdentity = useCallback((identity: HarnessIdentity) => patch({ identity }), [patch])
  const handleDomains = useCallback((event: { target: { value: string } }) => patch({ domains: event.target.value }), [patch])
  const handleBudget = useCallback((event: { target: { value: string } }) => patch({ timeBudget: event.target.value }), [patch])

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Harness — {title}</DialogTitle>
          <DialogDescription>What agents in this project may touch, and what they are told about the work.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-5">
          <Section title="Boundary" hint={BOUNDARY_EXPLANATION[draft.boundary]}>
            <SegmentedControl value={draft.boundary} onValueChange={handleBoundary} options={BOUNDARY_OPTIONS} size="sm" />
          </Section>
          {loosensBoundary(profile.boundary, draft) ? (
            <Notice
              tone="attention"
              placement="inline"
              role="status"
              emphasis={false}
              title="Agents in this project will be able to write anywhere on this machine, including files outside the project."
            />
          ) : null}
          {draft.boundary === "workspace" ? (
            <Section title="Network" hint={NETWORK_EXPLANATION[draft.network]}>
              <SegmentedControl value={draft.network} onValueChange={handleNetwork} options={NETWORK_OPTIONS} size="sm" />
              {draft.network === "allowlist" ? (
                <Textarea
                  aria-label="Allowed domains"
                  className="min-h-20 font-mono text-13"
                  value={draft.domains}
                  onChange={handleDomains}
                  placeholder={"github.com\n*.npmjs.org"}
                />
              ) : null}
            </Section>
          ) : null}
          <Section title="Identity" hint={IDENTITY_EXPLANATION[draft.identity]}>
            <SegmentedControl value={draft.identity} onValueChange={handleIdentity} options={IDENTITY_OPTIONS} size="sm" />
          </Section>
          <Section title="Prompt sections" hint="Switching one off removes its rules from the prompt and stops its end-of-turn check.">
            <div className="space-y-1.5">
              {HARNESS_SECTIONS.map((section) => (
                <div key={section} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-sm">{SECTION_LABELS[section]}</span>
                  <SegmentedControl
                    value={draft.sections[section] ? "on" : "off"}
                    onValueChange={(value) => setSection(section, value === "on")}
                    options={ON_OFF_OPTIONS}
                    size="sm"
                    className="shrink-0"
                  />
                </div>
              ))}
            </div>
          </Section>
          <Section title="Defaults for new sessions" hint="Model and effort a session starts with. A session can still pick its own.">
            <div className="space-y-2">
              {HARNESS_DEFAULT_PROVIDERS.map((provider) => <ProviderDefaultsRow key={provider} provider={provider} />)}
            </div>
          </Section>
          <Section title="Unattended time budget (minutes)" hint="Cron jobs and loops in this project stop after this long unless they set their own. Leave empty for none.">
            <Input aria-label="Unattended time budget" inputMode="numeric" className="tabular-nums" value={draft.timeBudget} onChange={handleBudget} />
          </Section>
          {error ? <p role="alert" className="break-words text-13 text-destructive-text">{error}</p> : null}
        </DialogBody>
        <DialogFooter>
          <DialogGhostButton onClick={() => handleOpenChange(false)}>Cancel</DialogGhostButton>
          <DialogPrimaryButton onClick={handleSave}>Save</DialogPrimaryButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function HarnessDialog(props: HarnessDialogProps): ReactNode {
  return (
    <harnessDraftStore.Provider init={{ profile: props.profile }} key={JSON.stringify(props.profile)}>
      <HarnessDialogInner {...props} />
    </harnessDraftStore.Provider>
  )
}
