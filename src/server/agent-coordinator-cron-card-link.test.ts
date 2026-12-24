import { expect, test } from "vite-plus/test"
import type { CardActor } from "#shared/boards/types.ts"
import { createBoardRegistry } from "#server/board-registry.ts"
import { createBoardStore } from "#server/board-store.adapter.ts"
import { EventStore } from "#server/event-store.ts"
import { InMemoryStorageBackend } from "#server/test-helpers/in-memory-storage.ts"
import { hangingClaudeSession } from "#server/test-helpers/hanging-claude-session.ts"
import { createOfflineCoordinator } from "#server/test-helpers/offline-coordinator.ts"

const USER: CardActor = { kind: "user" }

test("the chat a cron run spawns is linked to every card that links the chat the job was armed in, and to no other card", async () => {
  const store = new EventStore("/virtual-cron-card-link", new InMemoryStorageBackend())
  await store.initialize()
  const project = await store.openProject("/tmp/cron-card-link-proj")
  const origin = await store.createChat(project.id)

  const boardStore = createBoardStore({ filePath: ":memory:" })
  const boards = createBoardRegistry({ store: boardStore })
  const board = boards.createBoard({
    owner: { kind: "project", id: project.id },
    title: "Sprint",
    definition: {
      columns: [{ title: "Todo", semantic: "start", colorToken: "muted-icon", wipLimit: null }],
      cardFields: [],
      mappingDefaults: [],
    },
  })
  const [column] = boards.listColumns(board.id)
  const addCard = (title: string) => boards.createCard({ boardId: board.id, columnId: column.id, title, actor: USER })
  const linkedCards = [addCard("Nightly report"), addCard("Reporting epic")]
  addCard("Unrelated")
  for (const card of linkedCards) boards.addCardLink(card.id, "chat", origin.id)

  const coordinator = createOfflineCoordinator({
    store,
    onStateChange: () => {},
    startClaudeSession: hangingClaudeSession(),
    boardRegistry: boards,
  })
  try {
    const { jobId } = await coordinator.armCron(origin.id, "/cron nightly report spawn @daily")

    expect(await coordinator.fireCronJob(origin.id, jobId)).toBe("fired")

    const spawned = [...store.state.chatsById.keys()].filter((id) => id !== origin.id)
    expect(spawned).toHaveLength(1)
    const linkedToSpawned = boards.findCardsByLink("chat", spawned[0]).map((card) => card.id)
    expect(linkedToSpawned.sort()).toEqual(linkedCards.map((card) => card.id).sort())
  } finally {
    await coordinator.dispose()
    boards.close()
  }
})
