import { describe, expect, test } from "vite-plus/test"
import { createPane, createTab } from "#client/lib/paneTree/index.ts"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"
import { PaneShell } from "#client/components/panes/PaneShell.tsx"
import type { PaneContentRegistry } from "#client/components/panes/paneContentRegistry.ts"
import type { TabPresentationContext } from "#client/components/panes/tabPresentation.ts"

const registry: PaneContentRegistry = {
  chat: () => <div>chat</div>,
  board: () => null,
  page: () => null,
  changes: () => <div>changes</div>,
  terminal: (target) => <div>{target.terminalId}</div>,
}

const presentation: TabPresentationContext = { terminalTitles: {} }

describe("PaneShell render loop", () => {
  test("mounts and records activation without a render loop", async () => {
    const pane = createPane("p1", [
      createTab({ kind: "chat", chatId: "c1" }, 0),
      createTab({ kind: "terminal", terminalId: "t1" }, 0),
    ])

    const { loopWarnings, thrown, cleanup } = await renderForLoopCheck(
      <TooltipProvider>
        <PaneShell
          pane={pane}
          isFocused
          registry={registry}
          presentation={presentation}
          onSelectTab={() => undefined}
          onCloseTab={() => undefined}
          onShiftTab={() => undefined}
          onSplit={() => undefined}
        />
      </TooltipProvider>,
    )

    await cleanup()
    expect(thrown).toBeNull()
    expect(loopWarnings).toEqual([])
  })
})
