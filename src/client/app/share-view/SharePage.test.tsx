import { beforeEach, describe, expect, test } from "vite-plus/test"
import { createElement } from "react"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { MemoryRouter, Routes, Route, useNavigate, type NavigateFunction } from "react-router-dom"
import { useEffect } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import "#client/lib/testing/setupHappyDom.ts"
import { SharePage } from "#client/app/share-view/SharePage.tsx"
import { makeFakeHttpPort } from "#client/adapters/testing/makeFakePorts.ts"
import { waitFor } from "#client/lib/testing/waitFor.ts"
import type { ShareApiResponse } from "#client/api/share.ts"
import type { HttpPort } from "#client/ports/httpPort.ts"
import { CHAT_SNAPSHOT_VERSION, type ChatSnapshot } from "#shared/session-share/types.ts"

const snap: ChatSnapshot = {
  version: CHAT_SNAPSHOT_VERSION,
  chatMeta: { id: "c1", title: "Hello world", model: "claude", createdAt: 0 },
  entries: [{ kind: "user_prompt", _id: "m1", createdAt: 0, content: "ping" }],
  datasets: {},
  attachmentsManifest: [],
}

function shareHttp(status: number, body: ShareApiResponse) {
  const http = makeFakeHttpPort()
  http.routes.push({ method: "GET", url: "/api/share/", response: { ok: status < 400, status, body } })
  return http
}

async function settled(container: HTMLElement) {
  await act(async () => {
    await waitFor(() => container.querySelector("[data-state='loading']") === null, 2000, "share to load")
  })
}

async function mount(token: string, http: HttpPort): Promise<{ container: HTMLDivElement; cleanup: () => void }> {
  const container = document.createElement("div")
  document.body.appendChild(container)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const root = createRoot(container)
  await act(async () => {
    root.render(
      createElement(QueryClientProvider, { client: queryClient },
        createElement(MemoryRouter, { initialEntries: [`/share/${token}`] },
          createElement(Routes, null,
            createElement(Route, { path: "/share/:token", element: createElement(SharePage, { http }) }),
          ),
        ),
      ),
    )
  })
  return {
    container,
    cleanup: () => {
      act(() => root.unmount())
      container.remove()
    },
  }
}

describe("SharePage", () => {
  beforeEach(() => {
    document.body.innerHTML = ""
  })

  test("fetches /api/share/:token and renders snapshot", async () => {
    const http = shareHttp(200, { ok: true, snapshot: snap })
    const { container, cleanup } = await mount("tok-1", http)
    try {
      await settled(container)
      expect(http.calls).toEqual([{ method: "GET", url: "/api/share/tok-1" }])
      expect(container.innerHTML).toContain("Hello world")
      expect(container.innerHTML).toContain("ping")
    } finally {
      cleanup()
    }
  })

  test("renders not_found error for 404", async () => {
    const { container, cleanup } = await mount("tok-2", shareHttp(404, { ok: false, error: { kind: "not_found" } }))
    try {
      await settled(container)
      expect(container.innerHTML).toContain("Share not found")
      expect(container.querySelector("[data-state='error']")).not.toBeNull()
    } finally {
      cleanup()
    }
  })

  test("a page remounted in the same tab after the owner revoked the share says Share revoked and never shows the cached transcript", async () => {
    const http = shareHttp(200, { ok: true, snapshot: snap })
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const render = async (container: HTMLDivElement) => {
      const root = createRoot(container)
      await act(async () => {
        root.render(
          createElement(QueryClientProvider, { client: queryClient },
            createElement(MemoryRouter, { initialEntries: ["/share/tok-4"] },
              createElement(Routes, null, createElement(Route, { path: "/share/:token", element: createElement(SharePage, { http }) })),
            ),
          ),
        )
      })
      return root
    }
    const firstContainer = document.createElement("div")
    document.body.appendChild(firstContainer)
    const first = await render(firstContainer)
    await settled(firstContainer)
    expect(firstContainer.innerHTML).toContain("ping")
    act(() => first.unmount())
    firstContainer.remove()

    http.routes.splice(0, http.routes.length, { method: "GET", url: "/api/share/", response: { ok: false, status: 410, body: { ok: false, error: { kind: "revoked" } } } })
    const container = document.createElement("div")
    document.body.appendChild(container)
    const shown: string[] = []
    const observer = new MutationObserver(() => shown.push(container.innerHTML))
    observer.observe(container, { childList: true, subtree: true, characterData: true })
    const second = await render(container)
    try {
      shown.push(container.innerHTML)
      await act(async () => {
        await waitFor(() => container.innerHTML.includes("Share revoked"), 2000, "revoked page")
      })
      expect(shown.some((html) => html.includes("ping"))).toBe(false)
    } finally {
      observer.disconnect()
      act(() => second.unmount())
      container.remove()
    }
  })

  test("going back in the same tab to a share revoked in the meantime says Share revoked instead of loading forever or showing the cached transcript", async () => {
    const http = makeFakeHttpPort()
    http.routes.push(
      { method: "GET", url: "/api/share/tok-other", response: { ok: true, status: 200, body: { ok: true, snapshot: { ...snap, entries: [{ kind: "user_prompt", _id: "m2", createdAt: 0, content: "detour" }] } } } },
      { method: "GET", url: "/api/share/tok-5", response: { ok: true, status: 200, body: { ok: true, snapshot: snap } } },
    )
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const navigation: { go: NavigateFunction | null } = { go: null }
    function CaptureNavigate() {
      const navigate = useNavigate()
      useEffect(() => { navigation.go = navigate }, [navigate])
      return null
    }
    const container = document.createElement("div")
    document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(
        createElement(QueryClientProvider, { client: queryClient },
          createElement(MemoryRouter, { initialEntries: ["/share/tok-5"] },
            createElement(CaptureNavigate),
            createElement(Routes, null, createElement(Route, { path: "/share/:token", element: createElement(SharePage, { http }) })),
          ),
        ),
      )
    })
    try {
      await settled(container)
      expect(container.innerHTML).toContain("ping")
      await act(async () => { navigation.go?.("/share/tok-other") })
      await act(async () => {
        await waitFor(() => container.innerHTML.includes("detour"), 2000, "detour share")
      })
      http.routes.splice(1, 1, { method: "GET", url: "/api/share/tok-5", response: { ok: false, status: 410, body: { ok: false, error: { kind: "revoked" } } } })
      const shown: string[] = []
      const observer = new MutationObserver(() => shown.push(container.innerHTML))
      observer.observe(container, { childList: true, subtree: true, characterData: true })
      await act(async () => { navigation.go?.(-1) })
      await act(async () => {
        await waitFor(() => container.innerHTML.includes("Share revoked"), 2000, "revoked page")
      })
      observer.disconnect()
      expect(shown.some((html) => html.includes("ping"))).toBe(false)
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  test("renders revoked error for 410", async () => {
    const { container, cleanup } = await mount("tok-3", shareHttp(410, { ok: false, error: { kind: "revoked" } }))
    try {
      await settled(container)
      expect(container.innerHTML).toContain("Share revoked")
    } finally {
      cleanup()
    }
  })
})
