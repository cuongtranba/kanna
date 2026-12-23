import { act } from "react"
import { afterEach, describe, expect, test } from "vite-plus/test"
import { createPane, createTab, type PaneLeaf } from "#client/lib/paneTree/index.ts"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { useViewportStore } from "#client/stores/viewportStore.ts"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"
import { PaneTabStrip } from "#client/components/panes/PaneTabStrip.tsx"

const PHONE_WIDTH = 390

const tabs = Array.from({ length: 6 }, (_, index) =>
  createTab({ kind: "terminal", terminalId: `t${index}` }, index),
)

const pageTabs = [
  createTab({ kind: "page", page: "projects", path: "/" }, 0),
  createTab({ kind: "page", page: "directory", path: "/projects" }, 1),
  createTab({ kind: "page", page: "automations", path: "/automations" }, 2),
]

interface StripEvents {
  selected: string[]
  closed: string[]
}

function render(pane: PaneLeaf, width = PHONE_WIDTH, events: StripEvents = { selected: [], closed: [] }) {
  return renderClientMarkup(
    <TooltipProvider>
      <PaneTabStrip
        pane={pane}
        isPaneFocused
        width={width}
        presentation={{ terminalTitles: { t5: "Terminal F" } }}
        onSelectTab={(tabId) => { events.selected.push(tabId) }}
        onCloseTab={(tabId) => { events.closed.push(tabId) }}
        onShiftTab={() => undefined}
        onSplit={() => undefined}
      />
    </TooltipProvider>,
  )
}

function onProjects(): PaneLeaf {
  return { ...createPane("p", pageTabs), focusedTabId: pageTabs[1]?.tabId ?? null }
}

async function click(element: Element | null | undefined) {
  if (!(element instanceof HTMLElement)) throw new Error("nothing to click")
  await act(async () => { element.click() })
}

function switcherRows(): HTMLElement[] {
  return Array.from(document.body.querySelectorAll<HTMLElement>("[data-phone-tab-list] [data-tab-id]"))
}

afterEach(() => {
  useViewportStore.setState({ width: 0, height: 0 })
  useKannaStateStore.getState().setSidebarOpen(false)
})

describe("PaneTabStrip on a phone", () => {
  test("is one header naming the active destination in full beside the sidebar menu", async () => {
    useViewportStore.setState({ width: PHONE_WIDTH, height: 844 })
    const view = await render(onProjects())
    try {
      const header = view.container.querySelector("[data-pane-tab-strip]")
      expect(header?.querySelector("[data-active-destination]")?.textContent).toBe("Projects")
      expect(header?.querySelectorAll('[role="tab"]').length).toBe(0)
      await click(header?.querySelector('button[aria-label="Open sidebar"]'))
      expect(useKannaStateStore.getState().sidebarOpen).toBe(true)
    } finally {
      await view.cleanup()
    }
  })

  test("its tab switcher lists every open tab by full name and switches to the one picked", async () => {
    useViewportStore.setState({ width: PHONE_WIDTH, height: 844 })
    const events: StripEvents = { selected: [], closed: [] }
    const view = await render(onProjects(), PHONE_WIDTH, events)
    try {
      const trigger = view.container.querySelector('button[aria-label="Switch tab, 3 open"]')
      expect(trigger?.getAttribute("aria-expanded")).toBe("false")
      await click(trigger)
      expect(trigger?.getAttribute("aria-expanded")).toBe("true")
      expect(switcherRows().map((row) => row.textContent)).toEqual(["Home", "Projects", "Automations"])
      expect(switcherRows().find((row) => row.getAttribute("aria-current") === "page")?.textContent).toBe("Projects")
      await click(switcherRows()[2])
      expect(events.selected).toEqual([pageTabs[2]?.tabId])
      expect(switcherRows()).toEqual([])
    } finally {
      await view.cleanup()
    }
  })

  test("a tab is closed from the switcher without selecting it", async () => {
    useViewportStore.setState({ width: PHONE_WIDTH, height: 844 })
    const events: StripEvents = { selected: [], closed: [] }
    const view = await render(createPane("p", tabs), PHONE_WIDTH, events)
    try {
      await click(view.container.querySelector('button[aria-label="Switch tab, 6 open"]'))
      await click(document.body.querySelector('[data-phone-tab-list] button[aria-label="Close Terminal F"]'))
      expect(events).toEqual({ selected: [], closed: [tabs[5]?.tabId] })
    } finally {
      await view.cleanup()
    }
  })

  test("keeps the drag sensor on a pointer viewport", async () => {
    useViewportStore.setState({ width: 1200, height: 900 })

    const { html, cleanup } = await render(createPane("p", tabs), 1200)
    await cleanup()

    expect(html).toContain("touch-none")
    expect(html).not.toContain("touch-pan-x")
  })

  test("treats an unmeasured viewport as a pointer one", async () => {
    useViewportStore.setState({ width: 0, height: 0 })

    const { html, cleanup } = await render(createPane("p", tabs), 800)
    await cleanup()

    expect(html).toContain("touch-none")
  })
})
