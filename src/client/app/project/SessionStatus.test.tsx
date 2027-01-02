import { expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { ChatSessionStatusIcon } from "#client/app/project/SessionStatus.tsx"
import type { KannaStatus } from "#shared/types.ts"

const STATUS_NAMES: ReadonlyArray<readonly [KannaStatus, string]> = [
  ["idle", "Idle"],
  ["running", "Running"],
  ["waiting_for_user", "Needs you"],
  ["failed", "Failed"],
]

test.each(STATUS_NAMES)("the %s icon shows no text and keeps its name for assistive technology", (status, name) => {
  const host = document.createElement("div")
  host.innerHTML = renderToStaticMarkup(<ChatSessionStatusIcon chatId="chat-1" status={status} />)
  expect(host.textContent).toBe("")
  expect(host.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe(name)
})
