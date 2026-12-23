import { beforeEach, describe, expect, test } from "vite-plus/test"
import { useKeybindingsSectionStore } from "#client/stores/keybindingsSectionStore.ts"

describe("keybindingsSectionStore — keybinding drafts", () => {
  beforeEach(() => {
    useKeybindingsSectionStore.setState({ drafts: {}, saved: {} })
  })

  test("setDraft sets one action without the caller spreading the map", () => {
    useKeybindingsSectionStore.getState().setDraft("newChat", "mod+n")

    expect(useKeybindingsSectionStore.getState().drafts).toEqual({ newChat: "mod+n" })
  })

  test("setDraft preserves the other drafts", () => {
    useKeybindingsSectionStore.getState().setDraft("newChat", "mod+n")
    useKeybindingsSectionStore.getState().setDraft("newStack", "mod+shift+n")
    useKeybindingsSectionStore.getState().setDraft("newChat", "mod+t")

    expect(useKeybindingsSectionStore.getState().drafts).toEqual({
      newChat: "mod+t",
      newStack: "mod+shift+n",
    })
  })

  test("setDraft produces a new object so selectors see the change", () => {
    const before = useKeybindingsSectionStore.getState().drafts
    useKeybindingsSectionStore.getState().setDraft("newChat", "mod+n")
    expect(useKeybindingsSectionStore.getState().drafts).not.toBe(before)
  })

  test("a newly saved snapshot replaces untouched drafts but keeps a row still being edited", () => {
    const store = useKeybindingsSectionStore.getState()
    store.syncSaved({ toggleRightSidebar: "cmd+b, ctrl+b", openInFinder: "cmd+alt+f, ctrl+alt+f" })
    store.setDraft("toggleRightSidebar", "ctrl+shift+y")
    store.setDraft("openInFinder", "cmd+shift+u")

    store.syncSaved({ toggleRightSidebar: "ctrl+shift+y", openInFinder: "cmd+alt+f, ctrl+alt+f" })

    expect(useKeybindingsSectionStore.getState().drafts).toEqual({
      toggleRightSidebar: "ctrl+shift+y",
      openInFinder: "cmd+shift+u",
    })
  })

  test("re-setting the same value is a no-op", () => {
    useKeybindingsSectionStore.getState().setDraft("newChat", "mod+n")
    const after = useKeybindingsSectionStore.getState().drafts

    useKeybindingsSectionStore.getState().setDraft("newChat", "mod+n")

    expect(useKeybindingsSectionStore.getState().drafts).toBe(after)
  })
})
