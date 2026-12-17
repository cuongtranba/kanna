import { escapeHtml, renderPage } from "#server/remote-mcp/oauth-pages.ts"

export type McpOAuthCallbackOutcome =
  | { kind: "connected"; serverName: string; toolCount: number | null; warning?: string }
  | { kind: "failed"; serverName: string; message: string }
  | { kind: "expired" }

const CHECK_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`
const ALERT_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v5"/><path d="M12 16.5v.01"/></svg>`
const RETRY_STEP = "Go back to Kanna, open Settings, MCP servers, and choose Authenticate to try again."

function mark(tone: "success" | "failure"): string {
  return `<div class="mark ${tone}" aria-hidden="true">${tone === "success" ? CHECK_ICON : ALERT_ICON}</div>`
}

function toolsLine(toolCount: number | null): string {
  if (toolCount === null) return ""
  return toolCount === 1 ? " 1 tool is ready to use." : ` ${toolCount} tools are ready to use.`
}

export function renderMcpOAuthCallbackPage(outcome: McpOAuthCallbackOutcome): string {
  if (outcome.kind === "connected") {
    const name = escapeHtml(outcome.serverName)
    const warning = outcome.warning ? `<p class="detail">${escapeHtml(outcome.warning)}</p>\n` : ""
    return renderPage(`Connected to ${outcome.serverName}`, `${mark("success")}
<h1>Connected to ${name}</h1>
<p>Kanna signed in to the <strong>${name}</strong> MCP server and saved its token.${toolsLine(outcome.toolCount)}</p>
${warning}<p class="next">You can close this tab and go back to Kanna.</p>`)
  }
  if (outcome.kind === "failed") {
    const name = escapeHtml(outcome.serverName)
    return renderPage(`Could not connect to ${outcome.serverName}`, `${mark("failure")}
<h1>Could not connect to ${name}</h1>
<p>The provider sent you back to Kanna, but the sign-in did not finish.</p>
<p class="detail" role="alert">${escapeHtml(outcome.message)}</p>
<p class="next">${RETRY_STEP}</p>`)
  }
  return renderPage("Sign-in link expired", `${mark("failure")}
<h1>This sign-in link has expired</h1>
<p>Kanna has no MCP sign-in waiting for this redirect. It may have finished already, or a newer sign-in replaced it.</p>
<p class="next">${RETRY_STEP}</p>`)
}
