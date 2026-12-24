import { test, expect, describe } from "vite-plus/test"
import { act } from "react"
import { buttonNamed, clickOn, mountElement, typeInto } from "#client/lib/testing/mountView.tsx"
import { makeFakeDomPort } from "#client/adapters/testing/makeFakePorts.ts"
import { McpServersSection } from "#client/app/McpServersSection.tsx"
import type { McpServerConfig, McpServerPatch } from "#shared/types.ts"

const noopHandlers = {
  onCreate: async () => {},
  onUpdate: async () => {},
  onDelete: async () => {},
  onSetEnabled: async () => {},
  onSetSkills: async () => {},
  onTest: async () => {},
  onStartMcpOAuth: async (_id: string) => ({ ok: false as const, error: "noop" }),
  onCompleteMcpOAuth: async (_id: string, _callbackUrl: string) => ({ ok: false as const, error: "noop" }),
}

function stdio(
  name: string,
  status: McpServerConfig["lastTest"]["status"] = "untested",
): McpServerConfig {
  let lastTest: McpServerConfig["lastTest"]
  if (status === "ok") {
    lastTest = { status: "ok", testedAt: "", toolCount: 3 }
  } else if (status === "error") {
    lastTest = { status: "error", testedAt: "", message: "boom" }
  } else if (status === "pending") {
    lastTest = { status: "pending", startedAt: "" }
  } else {
    lastTest = { status: "untested" }
  }
  return {
    id: name,
    name,
    enabled: true,
    createdAt: "",
    updatedAt: "",
    lastTest,
    transport: "stdio",
    command: "/bin/ls",
    args: [],
    env: {},
  }
}

type Props = Parameters<typeof McpServersSection>[0]

async function mount(props: Props) {
  const view = await mountElement(<McpServersSection {...props} />)
  return { ...view, rerender: (next: Props) => view.render(<McpServersSection {...next} />) }
}

const listProps = {
  editing: { kind: "list" } as const,
  onSelect: () => {},
  onStartCreate: () => {},
  onCancelEditing: () => {},
}

describe("McpServersSection — empty state", () => {
  test("renders empty state when no servers", async () => {
    const { container } = await mount({
      servers: [],
      editing: { kind: "list" },
      onSelect: () => {},
      onStartCreate: () => {},
      onCancelEditing: () => {},
      handlers: noopHandlers,
    })
    expect(container.textContent).toContain("No custom MCP servers")
  })
})

describe("McpServersSection — list", () => {
  test("renders row with name and transport badge", async () => {
    const { container } = await mount({
      servers: [stdio("fs")],
      editing: { kind: "list" },
      onSelect: () => {},
      onStartCreate: () => {},
      onCancelEditing: () => {},
      handlers: noopHandlers,
    })
    expect(container.textContent).toContain("fs")
    expect(container.textContent?.toLowerCase()).toContain("stdio")
  })

  test("renders ok pill with tool count", async () => {
    const { container } = await mount({
      servers: [stdio("fs", "ok")],
      editing: { kind: "list" },
      onSelect: () => {},
      onStartCreate: () => {},
      onCancelEditing: () => {},
      handlers: noopHandlers,
    })
    expect(container.textContent).toContain("3 tools")
  })

  test("renders failed pill when last test errored", async () => {
    const { container } = await mount({
      servers: [stdio("fs", "error")],
      editing: { kind: "list" },
      onSelect: () => {},
      onStartCreate: () => {},
      onCancelEditing: () => {},
      handlers: noopHandlers,
    })
    expect(container.textContent).toContain("Failed")
  })

  test("focusing the failed pill reveals the full error detail", async () => {
    const { container } = await mount({
      servers: [stdio("fs", "error")],
      editing: { kind: "list" },
      onSelect: () => {},
      onStartCreate: () => {},
      onCancelEditing: () => {},
      handlers: noopHandlers,
    })
    const pill = [...container.querySelectorAll<HTMLElement>("[tabindex]")].find((el) => el.textContent === "Failed")
    expect(pill).toBeDefined()
    await act(async () => {
      pill!.focus()
    })
    expect(document.body.textContent).toContain("boom")
  })
})

describe("McpServersSection — editor", () => {
  test("editor shows Save changes heading for edit mode", async () => {
    const { container } = await mount({
      servers: [stdio("myserver")],
      editing: { kind: "edit", id: "myserver" },
      onSelect: () => {},
      onStartCreate: () => {},
      onCancelEditing: () => {},
      handlers: noopHandlers,
    })
    expect(container.textContent).toContain("Edit MCP server")
  })
})

function httpServer(id: string, oauth?: import("#shared/types.ts").McpOAuthState): McpServerConfig {
  return {
    id,
    name: id,
    enabled: true,
    createdAt: "",
    updatedAt: "",
    lastTest: { status: "untested" },
    transport: "http",
    url: "https://example.com/mcp",
    headers: {},
    ...(oauth !== undefined ? { oauth } : {}),
  }
}

describe("McpServersSection — OAuth controls", () => {
  test("clicking Authenticate calls onStartMcpOAuth with server id", async () => {
    const calledIds: string[] = []
    const server = httpServer("design", { enabled: true, status: "unauthenticated" })
    const { container } = await mount({
      servers: [server],
      editing: { kind: "edit", id: "design" },
      onSelect: () => {},
      onStartCreate: () => {},
      onCancelEditing: () => {},
      handlers: {
        ...noopHandlers,
        onStartMcpOAuth: async (id: string) => { calledIds.push(id); return { ok: false, error: "test" } },
      },
    })
    await clickOn(buttonNamed(container, "Authenticate"))
    expect(calledIds).toEqual(["design"])
  })
})

describe("McpServersSection — OAuth sign-in redirect", () => {
  const AUTH_URL = "https://as.example/authorize?state=s1"
  const waiting = httpServer("design", {
    enabled: true,
    status: "unauthenticated",
    flow: {
      codeVerifier: "v",
      state: "s1",
      issuer: "https://as.example",
      authorizationUrl: AUTH_URL,
      metadata: { issuer: "https://as.example", authorization_endpoint: "https://as.example/authorize", token_endpoint: "https://as.example/token", response_types_supported: ["code"] },
    },
  })

  function startingSignIn(callbackListening: boolean) {
    return {
      ...listProps,
      servers: [waiting],
      editing: { kind: "edit", id: "design" } as const,
      handlers: {
        ...noopHandlers,
        onStartMcpOAuth: async () => ({ ok: true as const, authorizationUrl: AUTH_URL, callbackListening }),
      },
    }
  }

  test("while Kanna listens for the redirect, the editor waits instead of asking for a pasted URL", async () => {
    const { container } = await mount(startingSignIn(true))
    await clickOn(buttonNamed(container, "Authenticate"))

    expect(container.textContent).toContain("Waiting for the provider to send you back")
    expect(container.querySelector(`a[href="${AUTH_URL}"]`)?.textContent).toContain("Open sign-in page")
    expect(container.querySelector('input[aria-label="Redirect URL"]')).toBeNull()

    await clickOn(buttonNamed(container, "Not redirected? Paste the URL instead"))
    expect(container.querySelector('input[aria-label="Redirect URL"]')).not.toBeNull()
  })

  test("switching OAuth off drops the sign-in in progress, so switching it back on starts clean", async () => {
    const { container } = await mount(startingSignIn(true))
    await clickOn(buttonNamed(container, "Authenticate"))
    expect(container.textContent).toContain("Waiting for the provider to send you back")

    const toggle = () => act(async () => {
      container.querySelector<HTMLInputElement>('input[aria-label="Enable OAuth"]')?.click()
    })
    await toggle()
    await toggle()

    expect(container.textContent).toContain("Authenticate")
    expect(container.textContent).not.toContain("Waiting for the provider")
  })

  test("when Kanna cannot listen on the callback port, the paste box shows at once and says why", async () => {
    const { container } = await mount(startingSignIn(false))
    await clickOn(buttonNamed(container, "Authenticate"))

    expect(container.textContent).toContain("Kanna could not listen on http://localhost:8765/callback")
    expect(container.querySelector('input[aria-label="Redirect URL"]')).not.toBeNull()
  })

  test("once the redirect is caught, the waiting panel gives way to a signed-in notice", async () => {
    const props = startingSignIn(true)
    const { container, rerender } = await mount(props)
    await clickOn(buttonNamed(container, "Authenticate"))

    await rerender({
      ...props,
      servers: [httpServer("design", { enabled: true, status: "authenticated", tokens: { access_token: "AT", token_type: "Bearer" } })],
    })

    expect(container.textContent).toContain("Signed in. Kanna received the redirect and saved the token.")
    expect(container.textContent).not.toContain("Waiting for the provider")
  })

  test("a refused sign-in replaces the waiting panel with the reason and a retry", async () => {
    const props = startingSignIn(true)
    const { container, rerender } = await mount(props)
    await clickOn(buttonNamed(container, "Authenticate"))

    await rerender({
      ...props,
      servers: [httpServer("design", { enabled: true, status: "error", errorMessage: "authorization was not granted: access_denied" })],
    })

    expect(container.textContent).toContain("Sign-in did not finish: authorization was not granted: access_denied")
    expect([...container.querySelectorAll("button")].some((b) => b.textContent === "Try again")).toBe(true)
  })
})

describe("McpServersSection — pre-registered OAuth client", () => {
  test("saving a Client ID keeps the stored tokens and sends the pre-registered client with the update", async () => {
    const updates: Array<{ id: string; patch: McpServerPatch }> = []
    const tokens = { access_token: "AT", token_type: "Bearer" }
    const server = httpServer("slack", { enabled: true, status: "authenticated", tokens })
    const { container } = await mount({
      ...listProps,
      servers: [server],
      editing: { kind: "edit", id: "slack" },
      handlers: { ...noopHandlers, onUpdate: async (id, patch) => { updates.push({ id, patch }) } },
    })

    await typeInto(container.querySelector<HTMLInputElement>('input[type="password"]')!, "s3cret")
    await typeInto(container.querySelector<HTMLInputElement>('input[placeholder="8765"]')!, "3118")
    const clientIdInput = [...container.querySelectorAll("span")]
      .find((span) => span.textContent === "Client ID (optional)")
      ?.parentElement?.querySelector("input")
    await typeInto(clientIdInput!, "slack-app-id")

    expect(container.textContent).toContain("http://localhost:3118/callback")
    await clickOn(buttonNamed(container, "Save changes"))

    expect(updates.at(-1)?.patch.oauth).toEqual({
      enabled: true,
      status: "authenticated",
      tokens,
      preRegisteredClient: { clientId: "slack-app-id", clientSecret: "s3cret", callbackPort: 3118 },
    })
  })
})

describe("McpServersSection — row actions", () => {
  test("edit and delete are addressable by the server name", async () => {
    const selected: string[] = []
    const { container } = await mount({
      ...listProps,
      servers: [stdio("fs")],
      onSelect: (id) => { selected.push(id) },
      handlers: noopHandlers,
    })

    const edit = container.querySelector<HTMLButtonElement>('[aria-label="Edit fs"]')
    expect(edit).not.toBeNull()
    expect(container.querySelector('[aria-label="Delete fs"]')).not.toBeNull()

    await clickOn(edit!)
    expect(selected).toEqual(["fs"])
  })

  test("delete asks for confirmation before calling onDelete", async () => {
    const deleted: string[] = []
    const dom = makeFakeDomPort()
    const props = {
      ...listProps,
      servers: [stdio("fs")],
      handlers: { ...noopHandlers, onDelete: async (id: string) => { deleted.push(id) } },
      dom,
    }

    dom.confirmResult = false
    const declined = await mount(props)
    await clickOn(buttonNamed(declined.container, "Delete fs"))
    expect(deleted).toEqual([])
    declined.unmount()

    dom.confirmResult = true
    const accepted = await mount(props)
    await clickOn(buttonNamed(accepted.container, "Delete fs"))
    expect(deleted).toEqual(["fs"])
  })
})

describe("McpServersSection — editor submit", () => {
  test("create submits the stdio input and leaves the editor", async () => {
    const created: unknown[] = []
    const cancelled: string[] = []
    const { container } = await mount({
      ...listProps,
      servers: [],
      editing: { kind: "create" },
      onCancelEditing: () => { cancelled.push("done") },
      handlers: { ...noopHandlers, onCreate: async (input) => { created.push(input) } },
    })

    await typeInto(container.querySelector<HTMLInputElement>('input[placeholder="fs"]')!, "fs")
    await typeInto(
      container.querySelector<HTMLInputElement>('input[placeholder="/usr/local/bin/mcp-filesystem"]')!,
      "/bin/ls",
    )

    await clickOn(buttonNamed(container, "Add server"))

    expect(created).toEqual([
      { name: "fs", transport: "stdio", command: "/bin/ls", args: [], env: {}, cwd: undefined },
    ])
    expect(cancelled).toEqual(["done"])
  })

  test("a failing save surfaces the error and stays in the editor", async () => {
    const { container } = await mount({
      ...listProps,
      servers: [],
      editing: { kind: "create" },
      handlers: { ...noopHandlers, onCreate: async () => { throw new Error("port in use") } },
    })

    await typeInto(container.querySelector<HTMLInputElement>('input[placeholder="fs"]')!, "fs")
    await clickOn(buttonNamed(container, "Add server"))

    expect(container.textContent).toContain("port in use")
    expect(container.textContent).toContain("Add MCP server")
  })

  test("an invalid name blocks submit and explains why", async () => {
    const created: unknown[] = []
    const { container } = await mount({
      ...listProps,
      servers: [],
      editing: { kind: "create" },
      handlers: { ...noopHandlers, onCreate: async (input) => { created.push(input) } },
    })

    await typeInto(container.querySelector<HTMLInputElement>('input[placeholder="fs"]')!, "kanna")

    expect(container.textContent).toContain("'kanna' is reserved.")
    expect(buttonNamed(container, "Add server").disabled).toBe(true)
    expect(created).toEqual([])
  })
})
