import { describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { buttonNamed, clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
import { CardDependencies, type BlockerCandidate } from "#client/components/boards/CardDependencies.tsx"
import type { CardBlocker } from "#shared/boards/dependencies.ts"
import type { ClientCommand } from "#shared/protocol.ts"

const CANDIDATES: readonly BlockerCandidate[] = [
  { id: "card-1", title: "Regenerate the client" },
  { id: "card-2", title: "Ship the API schema" },
  { id: "card-3", title: "Update the docs" },
]

interface Harness {
  container: HTMLElement
  commands: ClientCommand[]
  errors: string[]
  changes: { count: number }
}

async function mount(
  blockers: readonly CardBlocker[],
  options: { reject?: string } = {},
): Promise<Harness> {
  const commands: ClientCommand[] = []
  const errors: string[] = []
  const changes = { count: 0 }
  const socket = {
    command: <TResult,>(command: ClientCommand): Promise<TResult> => {
      commands.push(command)
      if (options.reject !== undefined) return Promise.reject(new Error(options.reject))
      return Promise.resolve(undefined as TResult)
    },
  }

  const { container } = await mountElement(
    <CardDependencies
      cardId="card-1"
      blockers={blockers}
      candidates={CANDIDATES}
      socket={socket}
      onChanged={() => {
        changes.count += 1
      }}
      onError={(message) => errors.push(message)}
    />,
  )
  return { container, commands, errors, changes }
}

function removeButton(container: HTMLElement, title: string): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>(
    `button[aria-label="Stop waiting on ${title}"]`,
  )
  if (!button) throw new Error(`no remove button for ${title} in: ${container.textContent ?? ""}`)
  return button
}

describe("CardDependencies", () => {
  test("lists each blocker, and marks a cleared one without relying on colour", async () => {
    const harness = await mount([
      { cardId: "card-2", title: "Ship the API schema", cleared: false },
      { cardId: "card-3", title: "Update the docs", cleared: true },
    ])
    expect(harness.container.textContent).toContain("Blocked by")
    expect(harness.container.textContent).toContain("Ship the API schema")
    expect(harness.container.textContent).toContain("Not done")
    expect(harness.container.textContent).toContain("Done")
  })

  test("removing an edge sends unblock and reports the change", async () => {
    const harness = await mount([{ cardId: "card-2", title: "Ship the API schema", cleared: false }])
    await clickOn(removeButton(harness.container, "Ship the API schema"))
    expect(harness.commands).toEqual([
      { type: "board.card.unblock", cardId: "card-1", blockedByCardId: "card-2" },
    ])
    expect(harness.changes.count).toBe(1)
  })

  test("picking a card in Add a blocker makes this card wait on it", async () => {
    const harness = await mount([])
    await clickOn(buttonNamed(harness.container, "Add a blocker"))
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (candidate) => candidate.textContent === "Update the docs",
    )
    await act(async () => {
      option?.click()
    })
    expect(harness.commands).toEqual([{ type: "board.card.block", cardId: "card-1", blockedByCardId: "card-3" }])
    expect(harness.changes.count).toBe(1)
  })

  test("a refused write surfaces the server's own sentence", async () => {
    const harness = await mount([{ cardId: "card-2", title: "Ship the API schema", cleared: false }], {
      reject: 'that would make the work circular: "A" → "B" → "A"',
    })
    await clickOn(removeButton(harness.container, "Ship the API schema"))
    expect(harness.errors).toEqual(['that would make the work circular: "A" → "B" → "A"'])
    expect(harness.changes.count).toBe(0)
  })

  test("renders nothing when there is neither a blocker nor anything to offer", async () => {
    const { container } = await mountElement(
      <CardDependencies
        cardId="card-1"
        blockers={[]}
        candidates={[{ id: "card-1", title: "Regenerate the client" }]}
        socket={{ command: () => Promise.resolve(undefined as never) }}
        onChanged={() => undefined}
        onError={() => undefined}
      />,
    )
    expect(container.textContent).toBe("")
  })
})
