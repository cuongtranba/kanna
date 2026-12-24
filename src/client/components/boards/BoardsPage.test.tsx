import { beforeEach, describe, expect, test } from "vite-plus/test"
import { buttonNamed, clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
import { BoardsPage, type BoardsPageSocket } from "#client/components/boards/BoardsPage.tsx"
import { useBoardsStore } from "#client/stores/boardsStore.ts"
import { useBoardsPageStore } from "#client/components/boards/BoardsPage.store.ts"
import type { BoardsSnapshot, ClientCommand, SubscriptionTopic } from "#shared/protocol.ts"


async function mount(props: {
  ownerKind: "project" | "stack"
  ownerId: string
  ownerName: string
  onSubscribe?: (topic: SubscriptionTopic) => void
}) {
  const commands: ClientCommand[] = []
  const socket: BoardsPageSocket = {
    subscribe: (topic: SubscriptionTopic, onSnapshot: (snapshot: BoardsSnapshot) => void) => {
      props.onSubscribe?.(topic)
      onSnapshot({ ownerKind: props.ownerKind, ownerId: props.ownerId, boards: [] })
      return () => undefined
    },
    command: <TResult,>(command: ClientCommand) => {
      commands.push(command)
      const type = (command as { type: string }).type
      return Promise.resolve((type === "board.templates.list" ? [] : undefined) as TResult)
    },
  }
  const { container } = await mountElement(
    <BoardsPage
      ownerKind={props.ownerKind}
      ownerId={props.ownerId}
      ownerName={props.ownerName}
      socket={socket}
      onOpenBoard={() => undefined}
    />,
  )
  return { container, commands }
}

beforeEach(() => {
  useBoardsStore.setState({ boardsByOwner: {}, viewByBoard: {}, pageSizeByBoard: {} })
  useBoardsPageStore.setState({
    picking: false,
    renamingId: null,
    error: null,
    templates: [],
    openMenuId: null,
  })
})

describe("BoardsPage owner routing", () => {
  test("subscribes to the boards topic scoped to a Stack owner, not \"project\"", async () => {
    const subscribedTopics: SubscriptionTopic[] = []
    await mount({
      ownerKind: "stack",
      ownerId: "stack-1",
      ownerName: "My Stack",
      onSubscribe: (topic) => {
        subscribedTopics.push(topic)
      },
    })
    expect(subscribedTopics[0]).toEqual({ type: "boards", ownerKind: "stack", ownerId: "stack-1" })
  })

  test("creating an empty board from a Stack page sends ownerKind: \"stack\"", async () => {
    const harness = await mount({ ownerKind: "stack", ownerId: "stack-1", ownerName: "My Stack" })

    await clickOn(buttonNamed(harness.container, "Empty board"))

    const created = harness.commands.find((c) => (c as { type: string }).type === "board.create")
    expect(created).toEqual({
      type: "board.create",
      ownerKind: "stack",
      ownerId: "stack-1",
      title: "Untitled board",
      templateId: null,
    })
  })

  test("a Stack board's owner name renders in the header, not a project name", async () => {
    const harness = await mount({ ownerKind: "stack", ownerId: "stack-1", ownerName: "My Stack" })
    expect(harness.container.textContent).toContain("My Stack")
  })

  test("a project owner still subscribes and creates under ownerKind: \"project\"", async () => {
    const subscribedTopics: SubscriptionTopic[] = []
    const harness = await mount({
      ownerKind: "project",
      ownerId: "proj-1",
      ownerName: "Project A",
      onSubscribe: (topic) => {
        subscribedTopics.push(topic)
      },
    })
    expect(subscribedTopics[0]).toEqual({ type: "boards", ownerKind: "project", ownerId: "proj-1" })

    await clickOn(buttonNamed(harness.container, "Empty board"))
    const created = harness.commands.find((c) => (c as { type: string }).type === "board.create")
    expect(created).toEqual({
      type: "board.create",
      ownerKind: "project",
      ownerId: "proj-1",
      title: "Untitled board",
      templateId: null,
    })
  })
})
