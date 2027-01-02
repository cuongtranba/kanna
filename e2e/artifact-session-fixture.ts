import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"

export const ARTIFACT_SESSION = "5e5510aa-0000-4000-8000-00000000a001"
export const ARTIFACT_TITLE = "Sketch the rail layout options"

export async function seedArtifactSession(home: string) {
  const cwd = join(home, "work/alpha/kanna-app")
  const dir = join(home, ".claude", "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"))
  await mkdir(dir, { recursive: true })
  const start = Date.now() - 60 * 60_000
  const at = (offset: number) => new Date(start + offset * 1_000).toISOString()
  const base = { sessionId: ARTIFACT_SESSION, cwd, version: "2.1.0" }
  const records: object[] = [
    { ...base, type: "user", uuid: "art-u0", timestamp: at(0), message: { role: "user", content: ARTIFACT_TITLE } },
    { ...base, type: "assistant", uuid: "art-a0", timestamp: at(1), message: { id: "art-m0", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: "The rail as a flow:\n\n```mermaid\nflowchart LR\n  Pinned --> Recent --> All\n```" }] } },
    { ...base, type: "assistant", uuid: "art-a1", timestamp: at(2), message: { id: "art-m1", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: "```kanna-ui\n{\"version\":1,\"title\":\"Rail sizes\",\"root\":\"t\",\"elements\":{\"t\":{\"type\":\"Text\",\"props\":{\"text\":\"Pinned 4, Recent 12\"}}}}\n```" }] } },
    { ...base, type: "assistant", uuid: "art-t0", timestamp: at(3), message: { id: "art-mt0", role: "assistant", model: "claude-opus-5-5", content: [{ type: "tool_use", id: "toolu_art_read", name: "Read", input: { file_path: join(cwd, "src/rail.ts") } }] } },
    { ...base, type: "user", uuid: "art-r0", timestamp: at(4), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_art_read", content: "export const RAIL = []" }] } },
    { ...base, type: "assistant", uuid: "art-t1", timestamp: at(5), message: { id: "art-mt1", role: "assistant", model: "claude-opus-5-5", content: [{ type: "tool_use", id: "toolu_art_write", name: "Write", input: { file_path: join(cwd, "src/rail-layout.ts"), content: "export const RAIL_GAP = 8\n" } }] } },
    { ...base, type: "user", uuid: "art-r1", timestamp: at(6), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_art_write", content: "File written" }] } },
    { ...base, type: "assistant", uuid: "art-t2", timestamp: at(7), message: { id: "art-mt2", role: "assistant", model: "claude-opus-5-5", content: [{ type: "tool_use", id: "toolu_art_ls", name: "Bash", input: { command: "ls src", description: "List sources" } }] } },
    { ...base, type: "user", uuid: "art-r2", timestamp: at(8), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_art_ls", content: "rail.ts\nrail-layout.ts" }] } },
    { ...base, type: "assistant", uuid: "art-a2", timestamp: at(9), message: { id: "art-m2", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: "The constant now reads:\n\n```ts\nexport const RAIL_GAP_PX = 8\n```" }] } },
  ]
  for (let index = 0; index < 60; index += 1) {
    records.push({ ...base, type: "user", uuid: `art-fu${index}`, timestamp: at(10 + index * 2), message: { role: "user", content: `Follow-up question ${index + 1} about spacing` } })
    records.push({ ...base, type: "assistant", uuid: `art-fa${index}`, timestamp: at(11 + index * 2), message: { id: `art-fm${index}`, role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: `Answer ${index + 1}: keep the gap at 8 px and let the label truncate.` }] } })
  }
  await writeFile(join(dir, `${ARTIFACT_SESSION}.jsonl`), records.map((record) => JSON.stringify(record)).join("\n") + "\n")
}

export const MOCKUP_SESSION = "5e5510aa-0000-4000-8000-00000000a002"
export const MOCKUP_PATH = "mockups/chat-header/index.html"
export const MOCKUP_HTML = [
  "<!doctype html>",
  "<title>Chat header</title>",
  "<h1>The chat header, cleaned up</h1>",
  "<p id=\"ran\">scripts off</p>",
  "<p id=\"reach\">unchecked</p>",
  "<script>",
  "document.getElementById('ran').textContent = 'scripts on'",
  "let reach = 'can reach Kanna'",
  "try { window.parent.document.title } catch { reach = 'cut off from Kanna' }",
  "document.getElementById('reach').textContent = reach",
  "</script>",
  "",
].join("\n")

export async function seedMockupSession(home: string) {
  const cwd = join(home, "work/alpha/kanna-app")
  const dir = join(home, ".claude", "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"))
  const file = join(cwd, MOCKUP_PATH)
  await mkdir(dir, { recursive: true })
  await mkdir(join(file, ".."), { recursive: true })
  await writeFile(file, MOCKUP_HTML)
  const start = Date.now() - 30 * 60_000
  const at = (offset: number) => new Date(start + offset * 1_000).toISOString()
  const base = { sessionId: MOCKUP_SESSION, cwd, version: "2.1.0" }
  const records: object[] = [
    { ...base, type: "user", uuid: "mock-u0", timestamp: at(0), message: { role: "user", content: "Mock up a cleaner chat header" } },
    { ...base, type: "assistant", uuid: "mock-t0", timestamp: at(1), message: { id: "mock-mt0", role: "assistant", model: "claude-opus-5-5", content: [{ type: "tool_use", id: "toolu_mock_write", name: "Write", input: { file_path: file, content: MOCKUP_HTML } }] } },
    { ...base, type: "user", uuid: "mock-r0", timestamp: at(2), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_mock_write", content: "File written" }] } },
    { ...base, type: "assistant", uuid: "mock-a0", timestamp: at(3), message: { id: "mock-m0", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: "The mockup is ready for review." }] } },
  ]
  await writeFile(join(dir, `${MOCKUP_SESSION}.jsonl`), records.map((record) => JSON.stringify(record)).join("\n") + "\n")
}

export const EDIT_SESSION = "5e5510aa-0000-4000-8000-00000000a003"
const GUARD = "  if (source === null) {\n    return null\n  }\n"
const CONVERT_CALL = "  return convert(source)"
const FILLER = Array.from({ length: 80 }, (_, index) => `export const STEP_${index + 1} = ${index + 1}`).join("\n")
export const EDITED_FILE = `${FILLER}\n\nexport function price(source: Price | null) {\n${GUARD}${CONVERT_CALL}\n}\n`

export async function seedEditSession(home: string) {
  const cwd = join(home, "work/alpha/kanna-app")
  const dir = join(home, ".claude", "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"))
  const file = join(cwd, "src/convert.ts")
  await mkdir(dir, { recursive: true })
  await mkdir(join(file, ".."), { recursive: true })
  await writeFile(file, EDITED_FILE)
  const start = Date.now() - 20 * 60_000
  const at = (offset: number) => new Date(start + offset * 1_000).toISOString()
  const base = { sessionId: EDIT_SESSION, cwd, version: "2.1.0" }
  const edit = (id: string, oldString: string, newString: string) => ({ type: "tool_use", id, name: "Edit", input: { file_path: file, old_string: oldString, new_string: newString } })
  const records: object[] = [
    { ...base, type: "user", uuid: "edit-u0", timestamp: at(0), message: { role: "user", content: "Prove the null guard is tested" } },
    { ...base, type: "assistant", uuid: "edit-t0", timestamp: at(1), message: { id: "edit-mt0", role: "assistant", model: "claude-opus-5-5", content: [edit("toolu_edit_remove", `${GUARD}${CONVERT_CALL}`, CONVERT_CALL)] } },
    { ...base, type: "user", uuid: "edit-r0", timestamp: at(2), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_edit_remove", content: "File edited" }] } },
    { ...base, type: "assistant", uuid: "edit-t1", timestamp: at(3), message: { id: "edit-mt1", role: "assistant", model: "claude-opus-5-5", content: [edit("toolu_edit_restore", CONVERT_CALL, `${GUARD}${CONVERT_CALL}`)] } },
    { ...base, type: "user", uuid: "edit-r1", timestamp: at(4), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_edit_restore", content: "File edited" }] } },
    { ...base, type: "assistant", uuid: "edit-a0", timestamp: at(5), message: { id: "edit-m0", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: "The mutant failed the test and the guard is back." }] } },
  ]
  await writeFile(join(dir, `${EDIT_SESSION}.jsonl`), records.map((record) => JSON.stringify(record)).join("\n") + "\n")
}

export const WIDE_SESSION = "5e5510aa-0000-4000-8000-00000000a004"
const WIDE_TOKEN = "/Users/fixture/work/alpha/".repeat(12)
const WIDE_EDIT_OLD = `  return open("${WIDE_TOKEN}", { retries: 1 })`
const WIDE_EDIT_NEW = `  return open("${WIDE_TOKEN}", { retries: 2, reason: "the first attempt can race the watcher that creates this folder" })`
const WIDE_FILES: Readonly<Record<string, string>> = {
  "wide.ts": `import { defineConfig } from "@playwright/test"\nexport default defineConfig({ testDir: "${WIDE_TOKEN}", use: { browserName: "webkit", viewport: { width: 2560, height: 1440 } } })\n`,
  "wide.json": JSON.stringify({ path: WIDE_TOKEN, nested: { note: "a long sentence that has to wrap inside the preview instead of running past its edge" } }),
  "wide.txt": `${WIDE_TOKEN}\n`,
  "wide.md": `# Wide notes\n\nSee \`${WIDE_TOKEN}\` and ${WIDE_TOKEN}\n`,
}

export async function seedWideSession(home: string) {
  const cwd = join(home, "work/alpha/kanna-app")
  const dir = join(home, ".claude", "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"))
  await mkdir(dir, { recursive: true })
  await mkdir(join(cwd, "wide"), { recursive: true })
  const start = Date.now() - 10 * 60_000
  const at = (offset: number) => new Date(start + offset * 1_000).toISOString()
  const base = { sessionId: WIDE_SESSION, cwd, version: "2.1.0" }
  const records: object[] = [{ ...base, type: "user", uuid: "wide-u0", timestamp: at(0), message: { role: "user", content: "Write the wide files" } }]
  const call = (id: string, name: string, input: object) => {
    const offset = records.length
    records.push({ ...base, type: "assistant", uuid: `wide-t${offset}`, timestamp: at(offset), message: { id: `wide-m${offset}`, role: "assistant", model: "claude-opus-5-5", content: [{ type: "tool_use", id, name, input }] } })
    records.push({ ...base, type: "user", uuid: `wide-r${offset}`, timestamp: at(offset + 1), message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: "Done" }] } })
  }
  for (const [name, content] of Object.entries(WIDE_FILES)) {
    await writeFile(join(cwd, "wide", name), content)
    call(`toolu_wide_${name.replace(".", "_")}`, "Write", { file_path: join(cwd, "wide", name), content })
  }
  const edited = join(cwd, "wide/edited.ts")
  await writeFile(edited, `export const ROOT = "${WIDE_TOKEN}"\n\nexport function start() {\n${WIDE_EDIT_NEW}\n}\n`)
  call("toolu_wide_edit", "Edit", { file_path: edited, old_string: WIDE_EDIT_OLD, new_string: WIDE_EDIT_NEW })
  records.push({ ...base, type: "assistant", uuid: "wide-a0", timestamp: at(records.length), message: { id: "wide-m-last", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: "The wide files are ready." }] } })
  await writeFile(join(dir, `${WIDE_SESSION}.jsonl`), records.map((record) => JSON.stringify(record)).join("\n") + "\n")
}
