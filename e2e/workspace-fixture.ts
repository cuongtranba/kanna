import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"

export interface FixtureSession {
  id: string
  project: string
  title: string
  ageMs: number
}

export const FIXTURE_PROJECTS = ["work/alpha/kanna-app", "work/beta/kanna-app", "work/rallium", "work/bulk"] as const

const HOUR = 3_600_000
const DAY = 24 * HOUR

function uuid(n: number): string {
  const hex = n.toString(16).padStart(12, "0")
  return `5e5510aa-0000-4000-8000-${hex}`
}

export function fixtureSessions(bulkCount: number): FixtureSession[] {
  const named: Array<[string, string, number]> = [
    ["work/alpha/kanna-app", "Review sidebar layout for the session rail", 2 * 60_000],
    ["work/beta/kanna-app", "Review sidebar spacing on mobile", 12 * 60_000],
    ["work/rallium", "Thêm phát hiện ngôn ngữ tiếng Việt cho trang đăng ký giải đấu và kiểm tra bản dịch dự phòng khi trình duyệt không gửi Accept-Language", 30 * 60_000],
    ["work/rallium", "Fix flaky assembly contact test", 3 * HOUR],
    ["work/alpha/kanna-app", "Refine the command palette shortcuts", 5 * HOUR],
    ["work/alpha/kanna-app", "Investigate reconnect duplicate events", 10 * DAY],
    ["work/beta/kanna-app", "Audit focus rings in dialogs", 12 * DAY],
  ]
  const sessions = named.map(([project, title, ageMs], index) => ({ id: uuid(index + 1), project, title, ageMs }))
  for (let index = 0; index < bulkCount; index += 1) {
    sessions.push({ id: uuid(1000 + index), project: "work/bulk", title: `Bulk task ${String(index + 1).padStart(3, "0")}`, ageMs: 2 * DAY + index * HOUR })
  }
  return sessions
}

function encodeProjectDir(cwd: string): string {
  return cwd.replace(/[^a-zA-Z0-9]/g, "-")
}

export const DUPLICATE_TITLE = "Duplicate fixture title"

export function duplicateTitleSessions(): FixtureSession[] {
  return ["work/alpha/kanna-app", "work/beta/kanna-app", "work/rallium", "work/alpha/kanna-app"].map((project, index) => ({ id: uuid(2000 + index), project, title: DUPLICATE_TITLE, ageMs: 60_000 }))
}

export async function seedWorkspace(home: string, bulkCount = 240, now = Date.now(), extra: readonly FixtureSession[] = []): Promise<FixtureSession[]> {
  for (const project of FIXTURE_PROJECTS) await mkdir(join(home, project), { recursive: true })
  const sessions = [...fixtureSessions(bulkCount), ...extra]
  for (const session of sessions) {
    const cwd = join(home, session.project)
    const dir = join(home, ".claude", "projects", encodeProjectDir(cwd))
    await mkdir(dir, { recursive: true })
    const at = (offset: number) => new Date(now - session.ageMs + offset).toISOString()
    const base = { sessionId: session.id, cwd, version: "2.1.0" }
    const records = [
      { ...base, type: "user", uuid: `${session.id}-u`, timestamp: at(0), message: { role: "user", content: session.title } },
      { ...base, type: "assistant", uuid: `${session.id}-a`, timestamp: at(1_000), message: { id: `${session.id}-m`, role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: `Fixture reply for: ${session.title}` }] } },
    ]
    await writeFile(join(dir, `${session.id}.jsonl`), records.map((record) => JSON.stringify(record)).join("\n") + "\n")
  }
  return sessions
}
