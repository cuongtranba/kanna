import { MCP_SOURCE_AUTONOMY_DEFAULTS } from "#shared/inbox/autonomy.ts"
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import "#client/lib/testing/setupHappyDom.ts"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import type { McpPollSource, McpSourceStatus } from "#shared/mcp-sources/types.ts"
import type { McpServerConfig } from "#shared/types.ts"
import { useMcpSourcesSectionStore } from "#client/stores/mcpSourcesSectionStore.ts"
import { McpSourcesSection, type McpSourcesSectionHandlers } from "#client/app/McpSourcesSection.tsx"

const SERVER: McpServerConfig = {
  id: "srv",
  name: "zalo-mcp",
  enabled: true,
  transport: "http",
  url: "http://127.0.0.1:3847/mcp",
  headers: {},
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  lastTest: { status: "untested" },
}

const SOURCE: McpPollSource = {
  id: "s1",
  name: "Zalo",
  mode: "poll",
  serverId: "srv",
  enabled: true,
  threadKeyPath: "threadId",
  senderPath: "senderName",
  textPath: "",
  handler: { mode: "spawn", projectId: "p1", template: "t", replyHint: "", pushEnabled: true },
  reply: null,
  tool: "zalo_get_messages",
  args: {},
  cursorArg: "since",
  cursorPath: "cursor",
  itemsPath: "messages",
  itemKeyPath: "messageId",
  intervalMs: 15000,
  autonomy: MCP_SOURCE_AUTONOMY_DEFAULTS,
  createdAt: 1,
  updatedAt: 1,
}

const STATUS: McpSourceStatus = { id: "s1", state: "polling", lastError: null, lastItemAt: null, itemCount: 4 }
const SIDEBAR = { starredProjectGroups: [], projectGroups: [], stacks: [] }

let root: Root | null = null
let container: HTMLElement | null = null

beforeEach(() => {
  useMcpSourcesSectionStore.setState({ editing: { kind: "list" }, confirmingDeleteId: null, error: null })
})

afterEach(async () => {
  await act(async () => {
    root?.unmount()
  })
  container?.remove()
  root = null
  container = null
})

function createHandlers() {
  const calls: string[] = []
  const handlers: McpSourcesSectionHandlers = {
    onCreate: async () => { calls.push("create") },
    onUpdate: async () => { calls.push("update") },
    onDelete: async (id) => { calls.push(`delete:${id}`) },
    onSetEnabled: async (id, enabled) => { calls.push(`enabled:${id}:${enabled}`) },
  }
  return { calls, handlers }
}

async function mount(statuses: readonly McpSourceStatus[], handlers: McpSourcesSectionHandlers): Promise<HTMLElement> {
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root!.render(<McpSourcesSection sources={[SOURCE]} statuses={statuses} servers={[SERVER]} sidebarData={SIDEBAR} handlers={handlers} />)
  })
  return container
}

async function click(host: HTMLElement, label: string): Promise<void> {
  const button = [...host.querySelectorAll("button")].find((candidate) => candidate.textContent?.includes(label))
  expect(button, label).toBeDefined()
  await act(async () => {
    button!.click()
  })
}

describe("McpSourcesSection", () => {
  test("a row names its server, mode, live state and item count, and surfaces the last error", async () => {
    const { handlers } = createHandlers()
    const host = await mount([{ ...STATUS, state: "backoff", lastError: "connection dropped" }], handlers)

    expect(host.textContent).toContain("zalo-mcp · Poll")
    expect(host.textContent).toContain("Retrying")
    expect(host.textContent).toContain("4 items")
    expect(host.textContent).toContain("connection dropped")
  })

  test("Disable sends setEnabled for that source", async () => {
    const { handlers, calls } = createHandlers()
    const host = await mount([STATUS], handlers)

    await click(host, "Disable")

    expect(calls).toEqual(["enabled:s1:false"])
  })

  test("Delete asks first and removes only after the confirmation", async () => {
    const { handlers, calls } = createHandlers()
    const host = await mount([STATUS], handlers)

    await click(host, "Delete")
    expect(calls).toEqual([])
    await click(host, "Delete Zalo?")

    expect(calls).toEqual(["delete:s1"])
  })

  test("the Zalo preset fills the subscribe form for a new source", async () => {
    const { handlers } = createHandlers()
    const host = await mount([STATUS], handlers)

    await click(host, "Add source")
    await click(host, "Zalo preset")

    expect(host.querySelector<HTMLTextAreaElement>("#mcp-source-uris")?.value).toBe("zalo://inbox")
    expect(host.querySelector<HTMLInputElement>("#mcp-source-sub-item-key")?.value).toBe("id")
    expect(host.querySelector<HTMLInputElement>("#mcp-source-resync")?.value).toBe("300")
  })

  test("mounting the section does not loop", async () => {
    const { handlers } = createHandlers()
    const result = await renderForLoopCheck(
      <McpSourcesSection sources={[SOURCE]} statuses={[STATUS]} servers={[SERVER]} sidebarData={SIDEBAR} handlers={handlers} />,
    )
    expect(result.loopWarnings).toEqual([])
    expect(result.thrown).toBeNull()
    await result.cleanup()
  })
})
