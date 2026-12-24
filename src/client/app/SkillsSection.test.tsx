import { afterEach, describe, expect, test } from "vite-plus/test"
import { act } from "react"
import type { InstalledSkillSummary } from "#shared/types.ts"
import type { WebSocketLike, WebSocketPort } from "#client/ports/webSocketPort.ts"
import { makeFakeDomPort, makeFakeTimerPort } from "#client/adapters/testing/makeFakePorts.ts"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { waitFor } from "#client/lib/testing/waitFor.ts"
import { usePendingActionsStore } from "#client/stores/pendingActionsStore.ts"
import { useSkillsSectionStore } from "#client/stores/skillsSectionStore.ts"
import { SkillsSection } from "#client/app/SkillsSection.tsx"
import { KannaSocket } from "#client/app/socket.ts"

const INSTALLED_SKILL: InstalledSkillSummary = {
  name: "release-notes",
  source: "acme/skills",
  sourceType: "github",
  sourceUrl: "https://github.com/acme/skills",
  installedAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
}

afterEach(() => {
  useSkillsSectionStore.setState(useSkillsSectionStore.getInitialState())
  usePendingActionsStore.setState(usePendingActionsStore.getInitialState())
})

async function mount(installed: InstalledSkillSummary[]) {
  const commands: { id: string; command: { type: string } }[] = []
  const messageHandlers: Array<(event?: Event | MessageEvent) => void> = []
  const ws: WebSocketLike = {
    readyState: 1,
    send: (data) => {
      const envelope = JSON.parse(data)
      if (envelope.type === "command") commands.push(envelope)
    },
    close: () => {},
    addEventListener: (type, handler) => {
      if (type === "message") messageHandlers.push(handler)
    },
  }
  const webSocket: WebSocketPort = { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3, create: () => ws }
  const socket = new KannaSocket("ws://localhost/ws", { dom: makeFakeDomPort(), timer: makeFakeTimerPort(), webSocket })
  socket.start()
  const answer = (type: string, result: object) => act(async () => {
    const envelope = commands.find((sent) => sent.command.type === type)
    const ack = new MessageEvent("message", { data: JSON.stringify({ v: 1, type: "ack", id: envelope?.id, result }) })
    messageHandlers.forEach((handler) => handler(ack))
  })
  const { container, cleanup } = await renderClientMarkup(<SkillsSection state={{ connectionStatus: "connected", socket }} />)
  await answer("skills.listInstalled", { lockFilePath: "/skills-lock.json", skills: installed })
  return {
    container,
    answer,
    packageCommands: () => commands.map((sent) => sent.command).filter((command) => command.type.startsWith("packages.")),
    cleanup: async () => {
      await cleanup()
      socket.dispose()
    },
  }
}

function checkButton(container: HTMLElement): HTMLButtonElement {
  const button = [...container.querySelectorAll("button")].find((candidate) => candidate.textContent === "Check")
  if (!button) throw new Error(`no Check button in: ${container.textContent ?? ""}`)
  return button
}

describe("SkillsSection", () => {
  test("lists the skills the server reports as installed", async () => {
    const { container, cleanup } = await mount([INSTALLED_SKILL])
    try {
      const [installedSection] = container.querySelectorAll("section")
      expect(installedSection?.textContent).toContain("release-notes")
    } finally {
      await cleanup()
    }
  })

  test("Check asks the server to look for updates and stays disabled until it answers", async () => {
    const { container, packageCommands, answer, cleanup } = await mount([])
    try {
      await act(async () => {
        checkButton(container).click()
      })
      expect(packageCommands()).toEqual([{ type: "packages.checkUpdates" }])
      expect(checkButton(container).disabled).toBe(true)
      await answer("packages.checkUpdates", {})
      await waitFor(() => !checkButton(container).disabled, 2000, "the check to settle")
    } finally {
      await cleanup()
    }
  })
})
