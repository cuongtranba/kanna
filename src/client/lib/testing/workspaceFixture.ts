import { act, createElement, type ReactElement } from "react"
import { createRoot } from "react-dom/client"
import { MemoryRouter } from "react-router-dom"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"
import { EMPTY_CHAT_ACTIVITY, type KannaStatus, type SidebarChatRow, type SidebarData } from "#shared/types.ts"

export function fixtureChat(chatId: string, title: string, status: KannaStatus, localPath: string, lastMessageAt: number, stackId?: string): SidebarChatRow {
  return { _id: chatId, _creationTime: 0, chatId, title, status, unread: false, localPath, provider: "claude", lastMessageAt, activity: EMPTY_CHAT_ACTIVITY, ...(stackId ? { stackId } : {}) }
}

function onCheckout(row: SidebarChatRow, checkoutPath: string): SidebarChatRow {
  return { ...row, checkoutPath }
}

export const WORKSPACE_DATA: SidebarData = {
  starredProjectGroups: [],
  projectGroups: [
    {
      groupKey: "p-alpha",
      localPath: "/work/alpha/kanna-app",
      chats: [
        fixtureChat("w1", "Review sidebar layout", "waiting_for_user", "/work/alpha/kanna-app", 900),
        onCheckout(fixtureChat("wt1", "Feature X on a worktree", "idle", "/work/alpha/kanna-app", 850), "/work/alpha/kanna-app-wt/feature-x"),
        fixtureChat("i1", "Old idle work", "idle", "/work/alpha/kanna-app", 100),
        fixtureChat("st1", "Stack worker", "running", "/work/alpha/kanna-app", 950, "s1"),
      ],
      previewChats: [],
      olderChats: [],
      defaultCollapsed: false,
    },
    {
      groupKey: "p-beta",
      localPath: "/work/beta/kanna-app",
      chats: [fixtureChat("w2", "Review sidebar spacing", "waiting_for_user", "/work/beta/kanna-app", 700)],
      previewChats: [],
      olderChats: [],
      defaultCollapsed: false,
    },
  ],
  stacks: [{ id: "s1", title: "Platform stack", projectIds: ["p-alpha", "p-beta"], memberCount: 2, createdAt: 0, updatedAt: 0 }],
}

export interface MountedView {
  container: HTMLElement
  render: (element: ReactElement) => Promise<void>
  unmount: () => void
}

export async function mountView(element: ReactElement): Promise<MountedView> {
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  const render = async (next: ReactElement) => {
    await act(async () => {
      root.render(createElement(MemoryRouter, null, createElement(TooltipProvider, null, next)))
    })
  }
  await render(element)
  return {
    container,
    render,
    unmount: () => {
      act(() => root.unmount())
      container.remove()
    },
  }
}

export function buttonNamed(container: HTMLElement, text: string): HTMLButtonElement {
  const match = [...container.querySelectorAll("button")].find((node) => node.textContent?.trim() === text || node.getAttribute("aria-label") === text)
    ?? [...container.querySelectorAll("button")].find((node) => node.textContent?.includes(text))
  if (!(match instanceof HTMLButtonElement)) throw new Error(`no button named ${text}`)
  return match
}

export async function clickOn(element: HTMLElement): Promise<void> {
  await act(async () => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
  })
}

export function sessionRowIds(container: HTMLElement): string[] {
  return [...container.querySelectorAll("[data-session-row]")].map((node) => node.getAttribute("data-session-row") ?? "")
}

export async function typeInto(field: HTMLTextAreaElement | HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    const prototype = field instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, value)
    field.dispatchEvent(new Event("input", { bubbles: true }))
  })
}
