import { useMemo, type ReactNode } from "react"
import { Asterisk, ChevronRight, Slash, UserRound } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import type { TranscriptMessageOf } from "#shared/types.ts"
import { MetaRow, MetaLabel, MetaText, MetaPill, ExpandableRow, VerticalLineContainer, TRANSCRIPT_CODE_CLASS } from "#client/components/messages/shared.tsx"
import { toTitleCase } from "#client/lib/formatters.ts"
import { toolIconByName } from "#client/lib/toolPresentation.ts"
import { cn } from "#client/lib/utils.ts"
import { mcpToolName, parseMcpToolName } from "#shared/tools.ts"
import { createToggleStore } from "#client/lib/createToggleStore.ts"

const CollapsibleSectionStore = createToggleStore("CollapsibleSection")

const SECTION_TOGGLE_CLASS =
  "flex cursor-pointer items-center gap-1 rounded-[7px] text-footer-text transition-colors duration-150 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none"
const ExpandableMcpServerStore = createToggleStore("ExpandableMcpServer")
const RawMessageSectionStore = createToggleStore("RawMessageSection")

interface Props {
  message: TranscriptMessageOf<"system_init">
  rawJson?: string
}

function CollapsibleSectionInner({ title, count, children, badge }: { title: string; count: number; children: ReactNode; badge?: ReactNode }) {
  const open = CollapsibleSectionStore.useScopedStore((s) => s.value)
  const setOpen = CollapsibleSectionStore.useScopedStore((s) => s.set)
  if (count === 0) return null
  return (
    <div className="flex flex-col gap-1.5">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={SECTION_TOGGLE_CLASS}>
        <ChevronRight aria-hidden strokeWidth={1.7} className={cn("size-3.5 text-chevron transition-transform duration-200 motion-reduce:transition-none", open && "rotate-90")} />
        <span>{title}</span>
        <span className="tabular-nums text-muted-foreground">{count}</span>
        {badge}
      </button>
      {open && <div className="ml-5">{children}</div>}
    </div>
  )
}

function CollapsibleSection({ title, count, children, badge }: { title: string; count: number; children: ReactNode; badge?: ReactNode }) {
  return (
    <CollapsibleSectionStore.Provider init={false}>
      <CollapsibleSectionInner title={title} count={count} badge={badge}>{children}</CollapsibleSectionInner>
    </CollapsibleSectionStore.Provider>
  )
}

interface PillSectionProps {
  title: string
  items: string[]
  icon?: LucideIcon
  getIcon?: (item: string) => LucideIcon
}

function PillSection({ title, items, icon, getIcon }: PillSectionProps) {
  if (items.length === 0) return null
  return (
    <CollapsibleSection title={title} count={items.length}>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <MetaPill key={item} icon={getIcon ? getIcon(item) : icon}>{item}</MetaPill>
        ))}
      </div>
    </CollapsibleSection>
  )
}

interface McpServerWithTools {
  name: string
  status: string
  error?: string
  tools: string[]
}

function StatusDot({ status }: { status: string }) {
  let color: string
  if (status === "connected") {
    color = "bg-status-done"
  } else if (status === "pending") {
    color = "bg-status-waiting"
  } else {
    color = "bg-destructive"
  }
  return <span className={cn("inline-block h-2 w-2 rounded-full shrink-0", color)} />
}

function statusLabel(status: string): string {
  switch (status) {
    case "connected": return "Connected"
    case "failed": return "Failed"
    case "needs-auth": return "Needs auth"
    case "pending": return "Connecting..."
    case "disabled": return "Disabled"
    default: return status
  }
}

function ExpandableMcpServerInner({ server }: { server: McpServerWithTools }) {
  const open = ExpandableMcpServerStore.useScopedStore((s) => s.value)
  const setOpen = ExpandableMcpServerStore.useScopedStore((s) => s.set)
  const isConnected = server.status === "connected"

  return (
    <div className="flex flex-col gap-1.5">
      <button
        onClick={() => isConnected && server.tools.length > 0 && setOpen(!open)}
        className={cn(
          "flex items-center gap-1.5",
          isConnected && server.tools.length > 0 && "cursor-pointer rounded-[7px] transition-colors duration-150 hover:text-foreground motion-reduce:transition-none"
        )}
      >
        {isConnected && server.tools.length > 0 && (
          <ChevronRight aria-hidden strokeWidth={1.7} className={cn("size-3 text-chevron transition-transform duration-200 motion-reduce:transition-none", open && "rotate-90")} />
        )}
        <StatusDot status={server.status} />
        <span className="text-footer-text">{toTitleCase(server.name)}</span>
        {isConnected ? (
          <span className="tabular-nums text-muted-foreground">{server.tools.length} tools</span>
        ) : (
          <span className="text-muted-foreground">{statusLabel(server.status)}</span>
        )}
      </button>
      {!isConnected && server.error && (
        <span className="ml-5 text-destructive-text">{server.error}</span>
      )}
      {open && server.tools.length > 0 && (
        <div className="flex flex-wrap gap-1.5 ml-5">
          {server.tools.map((tool) => (
            <MetaPill key={tool} icon={toolIconByName(mcpToolName(server.name, tool))}>{tool}</MetaPill>
          ))}
        </div>
      )}
    </div>
  )
}

function ExpandableMcpServer({ server }: { server: McpServerWithTools }) {
  return (
    <ExpandableMcpServerStore.Provider init={false}>
      <ExpandableMcpServerInner server={server} />
    </ExpandableMcpServerStore.Provider>
  )
}

function McpServerSection({ servers }: { servers: McpServerWithTools[] }) {
  if (servers.length === 0) return null

  const connected = servers.filter((s) => s.status === "connected")
  const disconnected = servers.filter((s) => s.status !== "connected")

  const badge = disconnected.length > 0 ? (
    <span className="flex items-center gap-1 ml-1">
      <StatusDot status="failed" />
      <span className="text-muted-foreground">{disconnected.length} disconnected</span>
    </span>
  ) : null

  return (
    <CollapsibleSection title="MCP Servers" count={servers.length} badge={badge}>
      <div className="flex flex-col gap-2">
        {connected.map((server) => (
          <ExpandableMcpServer key={server.name} server={server} />
        ))}
        {disconnected.map((server) => (
          <ExpandableMcpServer key={server.name} server={server} />
        ))}
      </div>
    </CollapsibleSection>
  )
}

function RawMessageSectionInner({ rawJson }: { rawJson: string }) {
  const open = RawMessageSectionStore.useScopedStore((s) => s.value)
  const setOpen = RawMessageSectionStore.useScopedStore((s) => s.set)
  return (
    <div className="flex flex-col gap-1.5">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={SECTION_TOGGLE_CLASS}>
        <ChevronRight aria-hidden strokeWidth={1.7} className={cn("size-3.5 text-chevron transition-transform duration-200 motion-reduce:transition-none", open && "rotate-90")} />
        <span>Raw Message</span>
      </button>
      {open && (
        <pre className={cn(TRANSCRIPT_CODE_CLASS, "ml-5 max-h-96 overflow-auto whitespace-pre-wrap break-all text-xs")}>
          {rawJson}
        </pre>
      )}
    </div>
  )
}

function RawMessageSection({ rawJson }: { rawJson: string }) {
  return (
    <RawMessageSectionStore.Provider init={false}>
      <RawMessageSectionInner rawJson={rawJson} />
    </RawMessageSectionStore.Provider>
  )
}

export function SystemMessage({ message, rawJson }: Props) {
  const { coreTools, mcpServersWithTools } = useMemo(() => {
    const mcpToolsByServer = new Map<string, string[]>()
    const core: string[] = []

    for (const tool of message.tools) {
      const parsed = parseMcpToolName(tool)
      if (parsed) {
        const existing = mcpToolsByServer.get(parsed.server) || []
        existing.push(parsed.tool)
        mcpToolsByServer.set(parsed.server, existing)
      } else {
        core.push(tool)
      }
    }

    const servers: McpServerWithTools[] = message.mcpServers.map((s) => ({
      name: s.name,
      status: s.status,
      error: s.error,
      tools: mcpToolsByServer.get(s.name) || [],
    }))

    return { coreTools: core, mcpServersWithTools: servers }
  }, [message.tools, message.mcpServers])

  return (
    <MetaRow>
      <ExpandableRow
        expandedContent={
          <VerticalLineContainer className="my-3 text-13">
            <div className="flex flex-col gap-3">
              <MetaText>{message.model}</MetaText>
              <PillSection title="Tools" items={coreTools} getIcon={(tool) => toolIconByName(tool)} />
              <PillSection title="Agents" items={message.agents} icon={UserRound} />
              <PillSection title="Commands" items={message.slashCommands} icon={Slash} />
              <McpServerSection servers={mcpServersWithTools} />
              {rawJson && <RawMessageSection rawJson={rawJson} />}
            </div>
          </VerticalLineContainer>
        }
      >
        <div className="relative flex size-[18px] items-center justify-center">
          <Asterisk aria-hidden strokeWidth={1.7} className="size-3.5 text-brand" />
        </div>
        <MetaLabel className="text-12 leading-[18px]">Session started</MetaLabel>
      </ExpandableRow>
    </MetaRow>
  )
}
