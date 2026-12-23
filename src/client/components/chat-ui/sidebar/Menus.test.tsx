import { describe, expect, test } from "vite-plus/test"
import { act, type ReactElement } from "react"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { ChatRowMenu, ProjectSectionMenu } from "#client/components/chat-ui/sidebar/Menus.tsx"

type MenuProps = Omit<Parameters<typeof ProjectSectionMenu>[0], "children">

function defaultProps(overrides: Partial<MenuProps> = {}): MenuProps {
  return {
    editorLabel: "VS Code",
    starred: false,
    onCopyPath: () => undefined,
    onShowArchived: () => undefined,
    onOpenInFinder: () => undefined,
    onOpenInEditor: () => undefined,
    onToggleStar: () => undefined,
    onHide: () => undefined,
    ...overrides,
  }
}

async function openMenu(menu: ReactElement) {
  const { cleanup } = await renderForLoopCheck(menu)
  const trigger = document.querySelector('[data-testid="menu-trigger"]')
  await act(async () => {
    trigger?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 1, clientY: 1 }))
  })
  return cleanup
}

async function openMenuText(menu: ReactElement) {
  const cleanup = await openMenu(menu)
  const text = document.body.textContent ?? ""
  await cleanup()
  return text
}

test.each([
  { starred: false, offered: "Star project", other: "Unstar project" },
  { starred: true, offered: "Unstar project", other: "Star project" },
])("offers '$offered' when starred is $starred", async ({ starred, offered, other }) => {
  const text = await openMenuText(
    <ProjectSectionMenu {...defaultProps({ starred })}>
      <button data-testid="menu-trigger">trigger</button>
    </ProjectSectionMenu>
  )
  expect(text).toContain(offered)
  expect(text).not.toContain(other)
})

test("choosing 'Star project' toggles the star once", async () => {
  let toggles = 0
  const cleanup = await openMenu(
    <ProjectSectionMenu {...defaultProps({ onToggleStar: () => { toggles += 1 } })}>
      <button data-testid="menu-trigger">trigger</button>
    </ProjectSectionMenu>
  )
  try {
    const star = [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent === "Star project")
    await act(async () => {
      star?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
    })
    expect(toggles).toBe(1)
  } finally {
    await cleanup()
  }
})

describe("ProjectSectionMenu — Edit instructions", () => {
  function openProjectMenu(overrides: Partial<MenuProps>) {
    return openMenuText(
      <ProjectSectionMenu {...defaultProps(overrides)}>
        <button data-testid="menu-trigger">trigger</button>
      </ProjectSectionMenu>
    )
  }

  test("offers 'Edit instructions' only where they can be edited", async () => {
    expect(await openProjectMenu({ onEditInstructions: () => undefined })).toContain("Edit instructions")

    const withoutHandler = await openProjectMenu({})
    expect(withoutHandler).toContain("Star project")
    expect(withoutHandler).not.toContain("Edit instructions")
  })
})

describe("ChatRowMenu — Pin", () => {
  function openChatMenu(pinned: boolean) {
    return openMenuText(
      <ChatRowMenu
        onRename={() => undefined}
        onOpenInFinder={() => undefined}
        onFork={() => undefined}
        onArchive={() => undefined}
        pinned={pinned}
        onTogglePin={() => undefined}
        onDelete={() => undefined}
      >
        <button data-testid="menu-trigger">trigger</button>
      </ChatRowMenu>
    )
  }

  test("offers 'Pin to top' for an unpinned chat", async () => {
    const text = await openChatMenu(false)
    expect(text).toContain("Pin to top")
    expect(text).not.toContain("Unpin")
  })

  test("offers 'Unpin' for a pinned chat", async () => {
    const text = await openChatMenu(true)
    expect(text).toContain("Unpin")
  })
})
