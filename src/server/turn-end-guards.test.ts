import { describe, expect, test } from "vite-plus/test"
import { FULL_ACCESS_HARNESS, type HarnessProfile } from "#shared/harness-profile.ts"
import type { ChatRecord, ProjectRecord } from "#server/events.ts"
import type { ModelEscalation } from "#server/model-escalation.ts"
import { createCoordinatorTurnEndGuards } from "#server/turn-end-guards.ts"

const BROKEN_MERMAID = "```mermaid\nflowchart TD\n  A --> B[/opt/app/current symlink]\n```"
const BROKEN_GENUI = "```kanna-ui\n{ not json\n```"

const chat: ChatRecord = {
  id: "chat-1",
  projectId: "proj-1",
  title: "Chat",
  createdAt: 0,
  updatedAt: 0,
  unread: false,
  provider: null,
  planMode: false,
  sessionTokensByProvider: {},
  sourceHash: null,
  lastTurnOutcome: null,
}

function guardsFor(harness: HarnessProfile) {
  const offers: { name: string; chatId: string }[] = []
  const project: ProjectRecord = { id: "proj-1", localPath: "/tmp/p", title: "P", createdAt: 0, updatedAt: 0, harness }
  const guards = createCoordinatorTurnEndGuards({
    genuiDatasets: undefined,
    mermaidGuardEnabled: true,
    store: { getChat: () => chat, getProject: () => project },
    buildEscalation: ({ name }): ModelEscalation => ({
      offer: async (chatId) => { offers.push({ name, chatId }) },
      forget: () => {},
    }),
  })
  return { guards, offers }
}

describe("turn-end guards follow the project's prompt sections", () => {
  test("a broken Mermaid diagram is offered back to the model while the Mermaid section is on", async () => {
    const { guards, offers } = guardsFor(FULL_ACCESS_HARNESS)

    await guards.claude.check("chat-1", [BROKEN_MERMAID])

    expect(offers.filter((offer) => offer.name === "mermaid")).toHaveLength(1)
  })

  test("with the Mermaid section off the same diagram is left alone", async () => {
    const { guards, offers } = guardsFor({ ...FULL_ACCESS_HARNESS, sections: { genui: true, mermaid: false, workflow: true } })

    await guards.claude.check("chat-1", [BROKEN_MERMAID])

    expect(offers).toEqual([])
  })

  test("a malformed Generative UI block is offered back while the section is on, for Claude and Codex", async () => {
    const { guards, offers } = guardsFor(FULL_ACCESS_HARNESS)

    await guards.claude.check("chat-1", [BROKEN_GENUI])
    await guards.codex.check("chat-1", [BROKEN_GENUI])

    expect(offers.filter((offer) => offer.name === "genui")).toHaveLength(2)
  })

  test("with the Generative UI section off the same block is left alone, for Claude and Codex", async () => {
    const { guards, offers } = guardsFor({ ...FULL_ACCESS_HARNESS, sections: { genui: false, mermaid: true, workflow: true } })

    await guards.claude.check("chat-1", [BROKEN_GENUI])
    await guards.codex.check("chat-1", [BROKEN_GENUI])

    expect(offers).toEqual([])
  })
})
