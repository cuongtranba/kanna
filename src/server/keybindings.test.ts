import { afterEach, describe, expect, test } from "vite-plus/test"
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { DEFAULT_KEYBINDINGS } from "#shared/types.ts"
import { KeybindingsManager, normalizeKeybindings, readKeybindingsSnapshot } from "#server/keybindings.ts"

let tempDirs: string[] = []
const TEST_FILE_PATH = "/tmp/kanna-test-keybindings.json"

afterEach(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })))
  tempDirs = []
})

async function createTempFilePath() {
  const dir = await mkdtemp(path.join(tmpdir(), "kanna-keybindings-"))
  tempDirs.push(dir)
  return path.join(dir, "keybindings.json")
}

test("DEFAULT_KEYBINDINGS includes stack-related actions", () => {
  expect(DEFAULT_KEYBINDINGS.newStack).toEqual(["cmd+alt+w"])
  expect(DEFAULT_KEYBINDINGS.newStackChat).toEqual(["cmd+alt+shift+n"])
  expect(DEFAULT_KEYBINDINGS.jumpToStacks).toEqual(["g s"])
})

describe("normalizeKeybindings", () => {
  test("falls back to defaults for invalid entries", () => {
    const snapshot = normalizeKeybindings({
      toggleEmbeddedTerminal: [],
      toggleRightSidebar: "Ctrl+B",
    }, TEST_FILE_PATH)

    expect(snapshot.bindings).toEqual(DEFAULT_KEYBINDINGS)
    expect(snapshot.warning).toContain("toggleEmbeddedTerminal")
    expect(snapshot.warning).toContain("toggleRightSidebar")
  })

  test("keeps valid shortcut arrays", () => {
    const snapshot = normalizeKeybindings({
      toggleEmbeddedTerminal: [" Cmd+K ", "Ctrl+`"],
      toggleRightSidebar: ["Ctrl+Shift+B"],
      openInFinder: ["Cmd+Alt+F"],
      openInEditor: ["Cmd+Shift+O"],
      addSplitTerminal: ["Cmd+Shift+J"],
      jumpToSidebarChat: ["Cmd+Alt"],
      createChatInCurrentProject: ["Cmd+Alt+N"],
      openAddProject: ["Cmd+Alt+O"],
      newStack: ["Cmd+Alt+W"],
      newStackChat: ["Cmd+Alt+Shift+N"],
      jumpToStacks: ["G S"],
    }, TEST_FILE_PATH)

    expect(snapshot).toEqual({
      bindings: {
        ...DEFAULT_KEYBINDINGS,
        toggleEmbeddedTerminal: ["cmd+k", "ctrl+`"],
        toggleRightSidebar: ["ctrl+shift+b"],
        openInFinder: ["cmd+alt+f"],
        openInEditor: ["cmd+shift+o"],
        addSplitTerminal: ["cmd+shift+j"],
        jumpToSidebarChat: ["cmd+alt"],
        createChatInCurrentProject: ["cmd+alt+n"],
        openAddProject: ["cmd+alt+o"],
        newStack: ["cmd+alt+w"],
        newStackChat: ["cmd+alt+shift+n"],
        jumpToStacks: ["g s"],
      },
      warning: null,
      filePathDisplay: TEST_FILE_PATH,
    })
  })
})

describe("readKeybindingsSnapshot", () => {
  test("returns defaults when the file does not exist", async () => {
    const filePath = await createTempFilePath()
    const snapshot = await readKeybindingsSnapshot(filePath)
    expect(snapshot).toEqual({
      bindings: DEFAULT_KEYBINDINGS,
      warning: null,
      filePathDisplay: filePath,
    })
  })

  test("returns a warning when the file contains invalid json", async () => {
    const filePath = await createTempFilePath()
    await writeFile(filePath, "{not-json", "utf8")

    const snapshot = await readKeybindingsSnapshot(filePath)
    expect(snapshot.bindings).toEqual(DEFAULT_KEYBINDINGS)
    expect(snapshot.warning).toContain("invalid JSON")
  })
})

describe("KeybindingsManager", () => {
  test("creates the keybindings file with defaults during initialization", async () => {
    const filePath = await createTempFilePath()
    const manager = new KeybindingsManager(filePath)

    await manager.initialize()

    expect(await Bun.file(filePath).json()).toEqual(DEFAULT_KEYBINDINGS)
    manager.dispose()
  })

  test("writes normalized bindings to disk", async () => {
    const filePath = await createTempFilePath()
    const manager = new KeybindingsManager(filePath)

    await manager.initialize()
    const snapshot = await manager.write({
      toggleEmbeddedTerminal: ["Cmd+K"],
      toggleRightSidebar: ["Ctrl+Shift+B"],
      openInFinder: ["Cmd+Alt+F"],
      openInEditor: ["Cmd+Shift+O"],
      addSplitTerminal: ["Cmd+Shift+J"],
      jumpToSidebarChat: ["Cmd+Alt"],
      createChatInCurrentProject: ["Cmd+Alt+N"],
      openAddProject: ["Cmd+Alt+O"],
      newStack: ["Cmd+Alt+W"],
      newStackChat: ["Cmd+Alt+Shift+N"],
      jumpToStacks: ["G S"],
    })

    expect(snapshot).toEqual({
      bindings: {
        ...DEFAULT_KEYBINDINGS,
        toggleEmbeddedTerminal: ["cmd+k"],
        toggleRightSidebar: ["ctrl+shift+b"],
        openInFinder: ["cmd+alt+f"],
        openInEditor: ["cmd+shift+o"],
        addSplitTerminal: ["cmd+shift+j"],
        jumpToSidebarChat: ["cmd+alt"],
        createChatInCurrentProject: ["cmd+alt+n"],
        openAddProject: ["cmd+alt+o"],
        newStack: ["cmd+alt+w"],
        newStackChat: ["cmd+alt+shift+n"],
        jumpToStacks: ["g s"],
      },
      warning: null,
      filePathDisplay: filePath,
    })
    expect(JSON.parse(await Bun.file(filePath).text())).toEqual(snapshot.bindings)

    manager.dispose()
  })

  test("concurrent writes leave exactly the last payload on disk as complete JSON, matching the snapshot", async () => {
    const filePath = await createTempFilePath()
    const manager = new KeybindingsManager(filePath)
    await manager.initialize()
    const letter = (index: number) => String.fromCharCode(97 + (index % 26))
    const payloads = Array.from({ length: 40 }, (_, index) => ({
      toggleEmbeddedTerminal: index % 2 === 0
        ? Array.from({ length: 30 }, (_, step) => `cmd+shift+${letter(step)}`)
        : [`cmd+${letter(index)}`],
    }))

    await Promise.all(payloads.map((bindings) => manager.write(bindings)))

    const last = normalizeKeybindings(payloads[payloads.length - 1], filePath).bindings
    expect(JSON.parse(await readFile(filePath, "utf8"))).toEqual(last)
    expect(manager.getSnapshot().bindings).toEqual(last)
    manager.dispose()
  })

  test("a write that cannot replace the file rejects, leaves no temporary file behind, and does not block the next write", async () => {
    const filePath = await createTempFilePath()
    await mkdir(path.join(filePath, "occupied"), { recursive: true })
    const manager = new KeybindingsManager(filePath)

    await expect(manager.write({ toggleEmbeddedTerminal: ["cmd+k"] })).rejects.toThrow()
    expect(await readdir(path.dirname(filePath))).toEqual(["keybindings.json"])

    await rm(filePath, { recursive: true })
    await manager.write({ toggleEmbeddedTerminal: ["cmd+k"] })
    expect(JSON.parse(await readFile(filePath, "utf8")).toggleEmbeddedTerminal).toEqual(["cmd+k"])
  })

  test("uses the runtime profile for the default keybindings path", () => {
    const previous = process.env.KANNA_RUNTIME_PROFILE
    process.env.KANNA_RUNTIME_PROFILE = "dev"

    const manager = new KeybindingsManager()

    expect(manager.filePath).toMatch(/\/\.kanna-dev\/keybindings\.json$/)

    if (previous === undefined) {
      delete process.env.KANNA_RUNTIME_PROFILE
    } else {
      process.env.KANNA_RUNTIME_PROFILE = previous
    }
  })
})
