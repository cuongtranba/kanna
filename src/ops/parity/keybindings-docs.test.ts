import { expect, test } from "vite-plus/test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { KEYBINDING_ACTIONS, KEYBINDING_DEFINITIONS } from "#shared/app-settings-types.ts"

const PAGE = readFileSync(join(import.meta.dirname, "..", "..", "..", "wiki", "src", "content", "docs", "reference", "keybindings.md"), "utf8")

test("the keybindings reference names every action that can be given a shortcut", () => {
  const unnamed = KEYBINDING_ACTIONS.map((action) => KEYBINDING_DEFINITIONS[action].label).filter((label) => !PAGE.includes(label))
  expect(unnamed).toEqual([])
})
