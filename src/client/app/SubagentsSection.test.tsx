import { describe, expect, test, vi } from "vite-plus/test"
import { buttonNamed, clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
import { SubagentsSection, type SubagentsSectionHandlers } from "#client/app/SubagentsSection.tsx"
import {
  DEFAULT_OPENROUTER_SDK_MODEL,
  mergeCustomModels,
  PROVIDERS,
  type ChatProviderPreferences,
  type CustomModelEntry,
  type ProviderCatalogEntry,
  type Subagent,
  type SubagentInput,
} from "#shared/types.ts"

const BASE_PROVIDERS: ProviderCatalogEntry[] = [...PROVIDERS]

function noopHandlers(): SubagentsSectionHandlers {
  return {
    onCreate: vi.fn(async () => ({ ok: true as const, subagent: makeSubagent() })),
    onUpdate: vi.fn(async () => ({ ok: true as const, subagent: makeSubagent() })),
    onDelete: vi.fn(async () => undefined),
  }
}

function makeSubagent(over: Partial<Subagent> = {}): Subagent {
  return {
    id: "sa-1",
    name: "reviewer",
    description: "code reviewer",
    provider: "claude",
    model: "claude-sonnet-4-6",
    modelOptions: { reasoningEffort: "high", contextWindow: "200k" },
    systemPrompt: "Review carefully.",
    contextScope: "previous-assistant-reply",
    triggerMode: "auto",
    createdAt: 100,
    updatedAt: 200,
    ...over,
  }
}

const defaultProviderPrefs: ChatProviderPreferences = {
  claude: {
    model: "claude-sonnet-4-6",
    modelOptions: { reasoningEffort: "high", contextWindow: "200k" },
    planMode: false,
  },
  codex: {
    model: "gpt-5.5",
    modelOptions: { reasoningEffort: "high", fastMode: false },
    planMode: false,
  },
  antigravity: { model: "gemini-4-carbon", modelOptions: { reasoningEffort: "medium" }, planMode: false },
  openrouter: {
    model: DEFAULT_OPENROUTER_SDK_MODEL,
    modelOptions: {},
    planMode: false,
  },
  custom: {
    model: "",
    modelOptions: {},
    planMode: false,
  },
}

function recordingHandlers(): { handlers: SubagentsSectionHandlers; saved: SubagentInput[] } {
  const saved: SubagentInput[] = []
  const handlers: SubagentsSectionHandlers = {
    ...noopHandlers(),
    onUpdate: async (_id, input) => {
      saved.push(input)
      return { ok: true as const, subagent: makeSubagent() }
    },
  }
  return { handlers, saved }
}

function mountSubagentsSection(props: Partial<Parameters<typeof SubagentsSection>[0]> & { subagents: Subagent[] }) {
  return mountElement(
    <SubagentsSection
      providerDefaults={defaultProviderPrefs}
      editing={{ kind: "list" }}
      onSelect={() => undefined}
      onStartCreate={() => undefined}
      onCancelEditing={() => undefined}
      handlers={noopHandlers()}
      availableProviders={BASE_PROVIDERS}
      {...props}
    />,
  )
}

describe("SubagentsSection — empty state", () => {
  test("renders empty CTA when no subagents", async () => {
    const { container } = await mountSubagentsSection({ subagents: [] })
    expect(container.textContent).toContain("No subagents yet")
    expect(container.textContent).toContain("Create subagent")
  })

  test("clicking Create subagent calls onStartCreate", async () => {
    const onStartCreate = vi.fn(() => undefined)
    const { container } = await mountSubagentsSection({ subagents: [], onStartCreate })
    const btn = buttonNamed(container, "Create subagent")
    expect(btn).toBeDefined()
    await clickOn(btn)
    expect(onStartCreate).toHaveBeenCalledTimes(1)
  })
})

describe("SubagentsSection — create form", () => {
  test("renders empty form when editing.kind === 'create'", async () => {
    const { container } = await mountSubagentsSection({
      subagents: [],
      editing: { kind: "create" },
    })
    const nameInput = container.querySelector<HTMLInputElement>("[data-testid='subagent-form-name']")
    expect(nameInput).toBeDefined()
    expect(nameInput?.value).toBe("")
    expect(container.textContent).toContain("System prompt")
    expect(container.textContent).toContain("Save")
    expect(container.textContent).toContain("Cancel")
  })

  test("Save button disabled when name is empty", async () => {
    const { container } = await mountSubagentsSection({
      subagents: [],
      editing: { kind: "create" },
    })
    const save = container.querySelector<HTMLButtonElement>("[data-testid='subagent-form-save']")
    expect(save).toBeDefined()
    expect(save?.disabled).toBe(true)
  })

  test("Cancel calls onCancelEditing", async () => {
    const onCancelEditing = vi.fn(() => undefined)
    const { container } = await mountSubagentsSection({ subagents: [], editing: { kind: "create" }, onCancelEditing })
    const cancel = buttonNamed(container, "Cancel")
    expect(cancel).toBeDefined()
    await clickOn(cancel)
    expect(onCancelEditing).toHaveBeenCalledTimes(1)
  })

  test("custom model from settings appears in Model dropdown", async () => {
    const customEntry: CustomModelEntry = {
      id: "claude-custom-preview",
      provider: "claude",
      label: "Claude Custom Preview",
      createdAt: 0,
      updatedAt: 0,
    }
    const availableProviders = mergeCustomModels(BASE_PROVIDERS, [customEntry])
    const { container } = await mountSubagentsSection({
      subagents: [],
      editing: { kind: "create" },
      availableProviders,
    })
    const trigger = container.querySelector<HTMLButtonElement>("[data-testid='subagent-form-model']")!
    await clickOn(trigger)
    expect(document.body.textContent).toContain("Claude Custom Preview")
  })

  test("name input enforces maxLength cap", async () => {
    const { container } = await mountSubagentsSection({
      subagents: [],
      editing: { kind: "create" },
    })
    const nameInput = container.querySelector<HTMLInputElement>("[data-testid='subagent-form-name']")!
    expect(nameInput.maxLength).toBe(64)
  })
})

describe("SubagentsSection — edit form", () => {
  test("loads subject values into form fields", async () => {
    const subagent = makeSubagent({ id: "sa-9", name: "auditor", systemPrompt: "Audit hard." })
    const { container } = await mountSubagentsSection({
      subagents: [subagent],
      editing: { kind: "edit", id: "sa-9" },
    })
    const nameInput = container.querySelector<HTMLInputElement>("[data-testid='subagent-form-name']")!
    expect(nameInput.value).toBe("auditor")
    const prompt = container.querySelector<HTMLTextAreaElement>("[data-testid='subagent-form-system-prompt']")!
    expect(prompt.value).toBe("Audit hard.")
  })

  test("switching a Claude subagent to Codex saves the Codex default model and options with it", async () => {
    const { handlers, saved } = recordingHandlers()
    const { container } = await mountSubagentsSection({
      subagents: [makeSubagent({ id: "sa-9" })],
      editing: { kind: "edit", id: "sa-9" },
      handlers,
    })
    await clickOn(buttonNamed(container, "Codex"))
    await clickOn(container.querySelector<HTMLButtonElement>("[data-testid='subagent-form-save']")!)
    expect(saved.map(({ provider, model, modelOptions }) => ({ provider, model, modelOptions }))).toEqual([
      { provider: "codex", model: "gpt-5.5", modelOptions: { reasoningEffort: "high", fastMode: false } },
    ])
  })

  test("server validation error renders under name field", async () => {
    const subagent = makeSubagent({ id: "sa-9", name: "auditor" })
    const handlers: SubagentsSectionHandlers = {
      onCreate: vi.fn(async () => ({ ok: false as const, error: { code: "DUPLICATE_NAME" as const, message: "Name already used" } })),
      onUpdate: vi.fn(async () => ({ ok: false as const, error: { code: "DUPLICATE_NAME" as const, message: "Name already used" } })),
      onDelete: vi.fn(async () => undefined),
    }
    const { container } = await mountSubagentsSection({ subagents: [subagent], editing: { kind: "edit", id: "sa-9" }, handlers })
    const desc = container.querySelector<HTMLInputElement>("[data-testid='subagent-form-description'] ")!
    expect(desc).toBeDefined()
    await clickOn(buttonNamed(container, "Full transcript"))
    const save = container.querySelector<HTMLButtonElement>("[data-testid='subagent-form-save']")!
    expect(save.disabled).toBe(false)
    await clickOn(save)
    expect(container.textContent).toContain("Name already used")
    expect(handlers.onUpdate).toHaveBeenCalledTimes(1)
  })
})

describe("SubagentsSection — trigger mode control", () => {
  test("switching to Manual makes form dirty and Save enabled", async () => {
    const subagent = makeSubagent({ id: "sa-9", triggerMode: "auto" })
    const { container } = await mountSubagentsSection({
      subagents: [subagent],
      editing: { kind: "edit", id: "sa-9" },
    })
    const save = container.querySelector<HTMLButtonElement>("[data-testid='subagent-form-save']")!
    expect(save.disabled).toBe(true)
    const manualBtn = buttonNamed(container, "Manual")
    expect(manualBtn).toBeDefined()
    await clickOn(manualBtn)
    expect(save.disabled).toBe(false)
  })
})

describe("SubagentsSection — delete confirm", () => {
  test("first click flips Delete to 'Confirm delete', second click calls onDelete", async () => {
    const onDelete = vi.fn(async (_id: string) => undefined)
    const handlers: SubagentsSectionHandlers = {
      ...noopHandlers(),
      onDelete,
    }
    const subagent = makeSubagent({ id: "sa-1" })
    const { container } = await mountSubagentsSection({ subagents: [subagent], editing: { kind: "edit", id: "sa-1" }, handlers })
    const deleteBtn = container.querySelector<HTMLButtonElement>("[data-testid='subagent-form-delete']")!
    expect(deleteBtn.textContent?.trim()).toBe("Delete")
    await clickOn(deleteBtn)
    expect(onDelete).not.toHaveBeenCalled()
    const flipped = container.querySelector<HTMLButtonElement>("[data-testid='subagent-form-delete']")!
    expect(flipped.textContent?.trim()).toBe("Confirm delete")
    await clickOn(flipped)
    expect(onDelete).toHaveBeenCalledWith("sa-1")
  })
})

describe("SubagentsSection — list rendering", () => {
  test("lists subagent names with provider chip", async () => {
    const { container } = await mountSubagentsSection({
      subagents: [
        makeSubagent({ id: "sa-1", name: "reviewer", provider: "claude" }),
        makeSubagent({ id: "sa-2", name: "auditor", provider: "codex", model: "gpt-5.5", modelOptions: { reasoningEffort: "high", fastMode: false } }),
      ],
    })
    expect(container.textContent).toContain("reviewer")
    expect(container.textContent).toContain("auditor")
    expect(container.textContent).toContain("Claude")
    expect(container.textContent).toContain("Codex")
  })

  test("clicking a list row calls onSelect with id", async () => {
    const onSelect = vi.fn((_id: string) => undefined)
    const { container } = await mountSubagentsSection({ subagents: [makeSubagent({ id: "sa-1", name: "reviewer" })], onSelect })
    const row = Array.from(container.querySelectorAll("button")).find((b) =>
      b.getAttribute("data-testid") === "subagent-row:sa-1",
    )
    expect(row).toBeDefined()
    await clickOn(row!)
    expect(onSelect).toHaveBeenCalledWith("sa-1")
  })
})

describe("SubagentsSection — beacon tools grant", () => {
  async function mountEditing(subagent: Subagent, handlers: SubagentsSectionHandlers) {
    const { container } = await mountSubagentsSection({
      subagents: [subagent],
      editing: { kind: "edit", id: subagent.id },
      handlers,
    })
    const checkbox = container.querySelector<HTMLInputElement>("[data-testid='subagent-form-allow-beacon-tools']")!
    const save = container.querySelector<HTMLButtonElement>("[data-testid='subagent-form-save']")!
    return { container, checkbox, save }
  }

  test("an ungranted subagent shows the box unchecked and granting it saves allowBeaconTools true", async () => {
    const { handlers, saved } = recordingHandlers()
    const { checkbox, save } = await mountEditing(makeSubagent({ id: "sa-9" }), handlers)
    expect(checkbox.checked).toBe(false)
    expect(save.disabled).toBe(true)
    await clickOn(checkbox)
    expect(save.disabled).toBe(false)
    await clickOn(save)
    expect(saved.map((input) => input.allowBeaconTools)).toEqual([true])
  })

  test("a granted subagent shows the box checked and revoking it saves allowBeaconTools false", async () => {
    const { handlers, saved } = recordingHandlers()
    const { checkbox, save } = await mountEditing(
      makeSubagent({ id: "sa-9", allowBeaconTools: true }),
      handlers,
    )
    expect(checkbox.checked).toBe(true)
    await clickOn(checkbox)
    await clickOn(save)
    expect(saved.map((input) => input.allowBeaconTools)).toEqual([false])
  })
})
