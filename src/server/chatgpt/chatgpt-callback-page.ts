import { escapeHtml, renderPage } from "#server/remote-mcp/oauth-pages.ts"
import type { ChatGptLoginOutcome } from "#shared/chatgpt/types.schema.ts"
import { CHATGPT_SIGN_IN_STEPS } from "#server/chatgpt/chatgpt-endpoints.ts"

const CHECK_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`
const ALERT_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v5"/><path d="M12 16.5v.01"/></svg>`
const RETRY_STEP = `To try again, ${CHATGPT_SIGN_IN_STEPS}.`

function mark(tone: "success" | "failure"): string {
  return `<div class="mark ${tone}" aria-hidden="true">${tone === "success" ? CHECK_ICON : ALERT_ICON}</div>`
}

export function renderChatGptCallbackPage(outcome: ChatGptLoginOutcome): string {
  if (outcome.kind === "connected") {
    const account = outcome.email === null ? "your ChatGPT account" : escapeHtml(outcome.email)
    const usage = outcome.planUsage
      ? "Agents in Kanna can now ask GPT on your ChatGPT plan."
      : `Plan usage was not granted, so agents cannot use it yet. To fix it, ${CHATGPT_SIGN_IN_STEPS}, sign in again and approve plan usage.`
    return renderPage("Signed in to ChatGPT", `${mark("success")}
<h1>Signed in to ChatGPT</h1>
<p>Kanna signed in as <strong>${account}</strong>. ${usage}</p>
<p class="next">You can close this tab.</p>`)
  }
  if (outcome.kind === "failed") {
    return renderPage("ChatGPT sign-in did not finish", `${mark("failure")}
<h1>ChatGPT sign-in did not finish</h1>
<p class="detail" role="alert">${escapeHtml(outcome.message)}</p>
<p class="next">${RETRY_STEP}</p>`)
  }
  return renderPage("Sign-in link expired", `${mark("failure")}
<h1>This sign-in link has expired</h1>
<p>Kanna has no ChatGPT sign-in waiting for this redirect. It may have finished already, or a newer sign-in replaced it.</p>
<p class="next">${RETRY_STEP}</p>`)
}
