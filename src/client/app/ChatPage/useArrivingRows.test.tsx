import { describe, expect, test } from "vite-plus/test"
import { mountElement } from "#client/lib/testing/mountView.tsx"
import { STAGGER_LIMIT } from "#client/lib/motion/index.ts"
import { useArrivingRows, type ArrivingRows } from "#client/app/ChatPage/useArrivingRows.ts"


interface Row {
  id: string
}

function rows(...ids: string[]): Row[] {
  return ids.map((id) => ({ id }))
}

async function mountHook(initial: Row[], chatId: string | null) {
  let latest: ArrivingRows | null = null

  function Probe({ data, resetKey }: { data: Row[]; resetKey: string | null }) {
    latest = useArrivingRows(data, resetKey)
    return null
  }

  const view = await mountElement(<Probe data={initial} resetKey={chatId} />)

  return {
    update(data: Row[], resetKey: string | null) {
      return view.render(<Probe data={data} resetKey={resetKey} />)
    },
    indexOf(id: string) {
      return latest?.indexOf(id)
    },
    result() {
      return latest
    },
  }
}

describe("useArrivingRows", async () => {
  test("a chat's existing backlog never animates on open", async () => {
    const hook = await mountHook(rows("a", "b", "c"), "chat-1")
    expect(hook.indexOf("a")).toBeUndefined()
    expect(hook.indexOf("c")).toBeUndefined()
  })

  test("only appended rows arrive, and they carry their position", async () => {
    const hook = await mountHook(rows("a", "b"), "chat-1")
    await hook.update(rows("a", "b", "c", "d"), "chat-1")

    expect(hook.indexOf("a")).toBeUndefined()
    expect(hook.indexOf("b")).toBeUndefined()
    expect(hook.indexOf("c")).toBe(0)
    expect(hook.indexOf("d")).toBe(1)
  })

  test("a burst past the cap shares the last delay", async () => {
    const before = rows("a")
    const burst = rows("a", ...Array.from({ length: 40 }, (_, i) => `row-${i}`))
    const hook = await mountHook(before, "chat-1")
    await hook.update(burst, "chat-1")

    expect(hook.indexOf("row-0")).toBe(0)
    expect(hook.indexOf(`row-${STAGGER_LIMIT - 1}`)).toBe(STAGGER_LIMIT - 1)
    expect(hook.indexOf("row-39")).toBe(STAGGER_LIMIT - 1)
  })

  test("the previous burst stops arriving once a new render settles", async () => {
    const hook = await mountHook(rows("a"), "chat-1")
    await hook.update(rows("a", "b"), "chat-1")
    expect(hook.indexOf("b")).toBe(0)

    await hook.update(rows("a", "b"), "chat-1")
    expect(hook.indexOf("b")).toBeUndefined()
  })

  test("switching chats does not animate the new chat's backlog", async () => {
    const hook = await mountHook(rows("a"), "chat-1")
    await hook.update(rows("x", "y", "z"), "chat-2")

    expect(hook.indexOf("x")).toBeUndefined()
    expect(hook.indexOf("z")).toBeUndefined()
  })

  test("the returned handle is reference-stable across renders", async () => {
    const hook = await mountHook(rows("a"), "chat-1")
    const first = hook.result()
    await hook.update(rows("a", "b"), "chat-1")
    expect(hook.result()).toBe(first)
  })
})
