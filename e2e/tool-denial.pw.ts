import { test, expect, type Page } from "@playwright/test"
import { join } from "node:path"
import { bootKanna } from "#e2e/boot.ts"
import { fixtureAgentPrompts } from "#e2e/fixture-agent/index.ts"
import { seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const REQUEST_ID = "synthetic-tool-request-1"
const SYNTHETIC_REQUEST = {
  _id: `pending-tool-request-${REQUEST_ID}`,
  createdAt: Date.now(),
  kind: "pending_tool_request",
  toolRequestId: REQUEST_ID,
  toolName: "mcp__fixture__write_file",
  arguments: { path: "notes/synthetic.txt", content: "never written" },
}

interface SentAnswer {
  chatId: string
  toolRequestId: string
  decision: { kind: string; reason?: string }
}

async function command(page: Page, id: string, body: object): Promise<Record<string, unknown>> {
  const envelope = JSON.parse(await wsCommand(page, id, body))
  if (envelope.type !== "ack") throw new Error(`${id} failed: ${JSON.stringify(envelope)}`)
  return envelope.result ?? {}
}

test("denying a synthetic tool request, even with a double press, sends one deny for exactly that request, the server never sees it, and nothing runs", async ({ page, browser }) => {
  const boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, agent: "fixture" })
  try {
    const setup = await browser.newPage()
    await setup.goto(`${boot.baseUrl}/projects`)
    await setup.waitForSelector("[data-sidebar]", { state: "attached" })
    const projectId = String((await command(setup, "open", { type: "project.open", localPath: join(boot.kannaHome, "work/alpha/kanna-app") })).projectId ?? "")
    const chatId = String((await command(setup, "chat", { type: "chat.create", projectId })).chatId ?? "")
    await setup.close()
    const promptsBefore = (await fixtureAgentPrompts(boot.kannaHome)).length

    const answers: SentAnswer[] = []
    await page.routeWebSocket(/\/ws$/, (socket) => {
      const server = socket.connectToServer()
      socket.onMessage((message) => {
        const envelope = JSON.parse(typeof message === "string" ? message : message.toString())
        if (envelope.type === "command" && envelope.command?.type === "chat.toolRequestAnswer") {
          answers.push(envelope.command)
          socket.send(JSON.stringify({ v: 1, type: "ack", id: envelope.id }))
          return
        }
        server.send(message)
      })
      server.onMessage((message) => {
        const text = typeof message === "string" ? message : message.toString()
        const envelope = JSON.parse(text)
        const data = envelope.type === "snapshot" && envelope.snapshot?.type === "chat" ? envelope.snapshot.data : null
        if (data && Array.isArray(data.messages) && answers.length === 0) {
          data.messages.push(SYNTHETIC_REQUEST)
          socket.send(JSON.stringify(envelope))
          return
        }
        socket.send(message)
      })
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${boot.baseUrl}/chat/${chatId}`)
    await expect(page.getByText("mcp__fixture__write_file")).toBeVisible()
    const deny = page.getByRole("button", { name: "Deny", exact: true })
    await expect(page.getByRole("button", { name: "Allow", exact: true })).toBeVisible()
    await deny.evaluate((button) => {
      if (!(button instanceof HTMLButtonElement)) throw new Error("Deny is not a button")
      button.click()
      button.click()
    })
    await expect.poll(() => answers.length).toBe(1)
    expect(answers).toEqual([{ type: "chat.toolRequestAnswer", chatId, toolRequestId: REQUEST_ID, decision: { kind: "deny", reason: "user_canceled" } }])
    await expect(page.getByRole("textbox", { name: "Session input" })).toBeVisible()
    expect((await fixtureAgentPrompts(boot.kannaHome)).length).toBe(promptsBefore)
  } finally {
    await boot.stop()
  }
})
