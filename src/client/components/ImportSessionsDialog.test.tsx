import { describe, expect, test } from "vite-plus/test"
import { clickOn, mountElement, typeInto } from "#client/lib/testing/mountView.tsx"
import { ImportSessionsDialog, type ImportSessionsDialogProps } from "#client/components/ImportSessionsDialog.tsx"

const ID = "4f9c2b1e-8a31-4c7d-9b2e-1a2b3c4d5e6f"

async function renderDialog(overrides: Partial<ImportSessionsDialogProps> = {}) {
  const calls = { importAll: 0, importSessions: [] as string[][] }
  const props: ImportSessionsDialogProps = {
    open: true,
    busy: false,
    onClose: () => {},
    onImportAll: async () => { calls.importAll += 1 },
    onImportSessions: async (ids) => { calls.importSessions.push(ids) },
    ...overrides,
  }
  await mountElement(<ImportSessionsDialog {...props} />)
  return { calls }
}

function importSessionsButton(): HTMLButtonElement {
  const button = [...document.querySelectorAll("button")].find((b) =>
    /^import sessions?$/i.test(b.textContent ?? ""),
  )
  expect(button).not.toBeUndefined()
  return button as HTMLButtonElement
}

function importAllButton(): HTMLButtonElement {
  const button = [...document.querySelectorAll("button")].find((b) =>
    /import all/i.test(b.textContent ?? ""),
  )
  expect(button).not.toBeUndefined()
  return button as HTMLButtonElement
}

describe("ImportSessionsDialog", () => {
  test("empty input: Import session disabled, Import all fires bulk", async () => {
    const { calls } = await renderDialog()
    expect(importSessionsButton().disabled).toBe(true)
    await clickOn(importAllButton())
    expect(calls.importAll).toBe(1)
  })

  test("pasted path + uuid list: extracts ids and fires onImportSessions", async () => {
    const { calls } = await renderDialog()
    const textarea = document.querySelector("textarea") as HTMLTextAreaElement
    expect(textarea).not.toBeNull()
    await typeInto(textarea, `/x/y/${ID}.jsonl\n00000000-0000-4000-8000-000000000000`)
    await clickOn(importSessionsButton())
    expect(calls.importSessions).toEqual([[ID, "00000000-0000-4000-8000-000000000000"]])
  })

  test("garbage input shows inline validation, no call", async () => {
    const { calls } = await renderDialog()
    const textarea = document.querySelector("textarea") as HTMLTextAreaElement
    await typeInto(textarea, "not-a-uuid")
    expect(document.body.textContent?.toLowerCase()).toContain("no valid session id")
    expect(importSessionsButton().disabled).toBe(true)
    expect(calls.importSessions).toEqual([])
  })

  test("busy disables all action buttons", async () => {
    await renderDialog({ busy: true })
    expect(importAllButton().disabled).toBe(true)
    expect(importSessionsButton().disabled).toBe(true)
  })
})
