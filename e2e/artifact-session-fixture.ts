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
