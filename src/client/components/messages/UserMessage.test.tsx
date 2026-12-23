import { describe, expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router-dom"
import type { CommandOrigin } from "#shared/command-origin.ts"
import { ThemeProvider } from "#client/hooks/useTheme.tsx"
import { UserMessage } from "#client/components/messages/UserMessage.tsx"
import { UserMessageStore } from "#client/components/messages/UserMessage.store.ts"

function render(content: string) {
  return renderToStaticMarkup(
    <ThemeProvider>
      <UserMessageStore.Provider init={undefined}>
        <UserMessage content={content} />
      </UserMessageStore.Provider>
    </ThemeProvider>,
  )
}

describe("UserMessage plate", () => {
  test("renders the message body", () => {
    expect(render("hello there")).toContain("hello there")
  })

  test("sits in a right-aligned bubble rather than on the rail", () => {
    const html = render("hi")
    expect(html).toContain("items-end")
    expect(html).toContain("ml-auto")
    expect(html).not.toContain("items-start")
  })

  test("sets the prompt in the bubble's reading type", () => {
    const html = render("hi")

    expect(html).toContain("text-16")
    expect(html).toContain("leading-[1.65]")
    expect(html).toContain("text-foreground")
  })

  test("draws the prototype bubble: tinted fill, 17px radius, 12px by 18px padding, at most 92% wide", () => {
    const html = render("hi")
    expect(html).toContain("bg-bubble")
    expect(html).toContain("rounded-[17px]")
    expect(html).toContain("px-[18px]")
    expect(html).toContain("py-3")
    expect(html).toContain("w-fit")
    expect(html).toContain("max-w-[92%]")
    expect(html).toContain("[overflow-wrap:anywhere]")
  })

  test("a one-paragraph prompt is itself the bubble paragraph, while a prompt of several blocks keeps each block outside any paragraph", () => {
    const single = render("hi there")
    expect(single).toMatch(/<span class="sr-only">You<\/span><p class="[^"]*bg-bubble[^"]*">hi there<\/p>/)

    const several = render("first\n\nsecond")
    expect(several).not.toMatch(/<p[^>]*bg-bubble/)
    expect(several).not.toMatch(/<p[^>]*>(?:(?!<\/p>).)*<p/)
    expect(several).toContain("first")
    expect(several).toContain("second")
  })

  test("exposes a data-user-prompt marker for navigation", () => {
    const html = render("hi")
    expect(html).toContain('data-user-prompt="true"')
  })

  test("carries no rail accent, border, or shadow around the bubble", () => {
    const html = render("hi")
    expect(html).not.toMatch(/\bborder-l/)
    expect(html).not.toMatch(/\bborder\b/)
    expect(html).not.toMatch(/\bshadow/)
  })

  test("announces the speaker exactly once, to screen readers only", () => {
    const html = render("hi")
    expect(html.split(">You<").length - 1).toBe(1)
    expect(html).toContain('<span class="sr-only">You</span>')
    expect(html).not.toContain('aria-hidden="true"')
  })

  test("stacks attachments, the bubble and its metadata in one column", () => {
    const html = render("hi")
    expect(html).toContain("flex-col")
    expect(html).not.toContain("sm:flex-row")
    expect(html).not.toContain("sm:w-12")
  })

  test("uses token colours, never a literal one", () => {
    const html = render("hi")
    expect(html).toContain("text-foreground")
    expect(html).not.toMatch(/#[0-9a-fA-F]{6}/)
  })

  test("keeps links, inline code, and code blocks readable inside the prompt", () => {
    const html = render("Read [the guide](https://example.com) and run `bun test`.\n\n```ts\nconst ready = true\n```")

    expect(html).toContain('href="https://example.com"')
    expect(html).toContain("<code")
    expect(html).toContain("<pre")
    expect(html).toContain("const ready = true")
  })
})

describe("UserMessage expanded command", () => {
  function renderExpanded(kind: "skill" | "command") {
    return renderToStaticMarkup(
      <ThemeProvider>
        <UserMessageStore.Provider init={undefined}>
          <UserMessage content="/kanna-test src" expandedCommand={{ name: "kanna-test", kind }} />
        </UserMessageStore.Provider>
      </ThemeProvider>,
    )
  }

  test("keeps the typed line as the body", () => {
    expect(renderExpanded("skill")).toContain("/kanna-test src")
  })

  test("names what ran, and whether it was a skill or a command", () => {
    expect(renderExpanded("skill")).toContain("skill")
    expect(renderExpanded("command")).toContain("command")
    expect(renderExpanded("skill")).toContain("kanna-test")
  })

  test("reads as muted metadata rather than a coloured badge", () => {
    const html = renderExpanded("skill")
    expect(html).toContain("text-muted-foreground")
    expect(html).not.toMatch(/text-(warning|info|success|destructive)\b/)
  })

  test("says nothing when nothing was expanded", () => {
    const html = renderToStaticMarkup(
      <ThemeProvider>
        <UserMessageStore.Provider init={undefined}>
          <UserMessage content="plain message" />
        </UserMessageStore.Provider>
      </ThemeProvider>,
    )
    expect(html).not.toContain("ran the")
  })
})

describe("UserMessage origin", () => {
  function renderOrigin(origin?: CommandOrigin) {
    return renderToStaticMarkup(
      <MemoryRouter>
        <ThemeProvider>
          <UserMessageStore.Provider init={undefined}>
            <UserMessage content="start the build" origin={origin} />
          </UserMessageStore.Provider>
        </ThemeProvider>
      </MemoryRouter>,
    )
  }

  test("labels a message that arrived over MCP with the client that sent it", () => {
    const html = renderOrigin({ kind: "remote_mcp", clientId: "client-1", clientName: "ChatGPT", via: "oauth", tool: "send_message", callId: "call-1" })
    expect(html).toContain("via MCP · ChatGPT")
    expect(html).toContain("text-muted-foreground")
  })

  test("falls back to the client id when the client sent no name", () => {
    const html = renderOrigin({ kind: "remote_mcp", clientId: "password", via: "password", tool: "send_message", callId: "call-1" })
    expect(html).toContain("via MCP · password")
  })

  test("labels a message from another chat and links to the chat that sent it", () => {
    const html = renderOrigin({ kind: "peer_chat", fromChatId: "chat-9", fromTitle: "Backend", fromProjectId: "project-1", fromProjectTitle: "API", messageId: "msg-1" })
    expect(html).toContain("from chat · Backend")
    expect(html).toContain('href="/chat/chat-9"')
    expect(html).toContain(">Backend</span>")
    expect(html).not.toContain(">You</span>")
  })

  test("says nothing about the source of a message typed in the app", () => {
    expect(renderOrigin()).not.toContain("via MCP")
  })
})
