import { afterEach, expect, test } from "vite-plus/test"
import { createElement } from "react"
import { buttonNamed, clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
import { buildWorld } from "#client/lib/world/worldModel.ts"
import { useWorldStore } from "#client/stores/worldStore.ts"
import { WorldScreen } from "#client/app/WorldPage.tsx"

const WORLD = buildWorld([{ projectId: "p1", label: "kanna", chats: [{ chatId: "c1", title: "Nightly audit", status: "waiting_for_user", unread: false }] }])

afterEach(() => {
  useWorldStore.setState({ player: null, target: null })
})

test("the player opens the session of the agent it stands beside", async () => {
  useWorldStore.setState({ target: { kind: "chat", chatId: "c1", title: "Nightly audit", status: "waiting_for_user" } })
  const opened: string[] = []
  const { container } = await mountElement(createElement(WorldScreen, { world: WORLD, onOpen: (path: string) => opened.push(path) }))
  await clickOn(buttonNamed(container, "Talk to Nightly audit · Needs you"))
  expect(opened).toEqual(["/chat/c1"])
})

test("a world with no projects says how buildings appear", async () => {
  const { container } = await mountElement(createElement(WorldScreen, { world: buildWorld([]), onOpen: () => undefined }))
  expect(container.textContent).toContain("No projects yet")
})
