import { describe, expect, test } from "vite-plus/test"
import { parseMermaid } from "#server/mermaid-parse.adapter.ts"
import { validateMermaid } from "#shared/mermaid-validate.ts"

const KIOSK_DIAGRAM = [
  "flowchart TD",
  "  CI[CI build kiosk-app] --> Artifact[Signed AppImage + sha256 + version]",
  "  Artifact --> CIB[CIB kiosk artifact storage]",
  "  CIB --> CS[Cockpit-Setup]",
  "  CS --> Install[/opt/cubedoc-kiosk-app/releases/<version>/]",
  "  Install --> Current[/opt/cubedoc-kiosk-app/current symlink]",
  "  Current --> Systemd[systemd user/service or kiosk session]",
  "  Systemd --> Electron[kiosk-app Electron]",
  "  CS --> CIBReport[Report installed version/status to CIB]",
].join("\n")

const KIOSK_DIAGRAM_FIXED = KIOSK_DIAGRAM.replace(
  "Current[/opt/cubedoc-kiosk-app/current symlink]",
  'Current["/opt/cubedoc-kiosk-app/current symlink"]',
)

describe("parseMermaid", () => {
  test("turns mermaid's own rejection of the kiosk diagram into a line, an excerpt and the quoted fix", async () => {
    const result = await validateMermaid(parseMermaid, KIOSK_DIAGRAM)
    if (result.ok) throw new Error("mermaid accepted a path label that never closes")
    expect(result.defect.line).toBe(6)
    expect(result.defect.excerpt).toContain("Current[/opt/cubedoc-kiosk-app/current symlink]")
    expect(result.defect.excerpt).toContain("^")
    expect(result.defect.hint).toContain('Current["/opt/cubedoc-kiosk-app/current symlink"]')
  }, 30_000)

  test.each([
    ["a bracket", "A --> B[fetch (no header)]", 'A["a (b)"]'],
    ["a pipe", "A --> B[left | right]", 'A["a (b)"]'],
    ["a double quote", 'A --> B[say "hi"]', "#quot;"],
  ])("tells the model to quote a label that holds %s", async (_name, line, advice) => {
    const result = await validateMermaid(parseMermaid, `flowchart TD\n  ${line}`)
    if (result.ok) throw new Error("mermaid accepted an unquoted label it used to reject")
    expect(result.defect.summary).toContain(advice)
  }, 30_000)

  test("accepts the kiosk diagram once the path label is quoted", async () => {
    expect(await parseMermaid(KIOSK_DIAGRAM_FIXED)).toEqual({ ok: true })
  }, 30_000)

  test.each([
    ["flowchart", "flowchart TD\n  A --> B"],
    ["sequence", "sequenceDiagram\n  A->>B: hi"],
    ["class", "classDiagram\n  class A { +x() }"],
    ["state", "stateDiagram-v2\n  [*] --> S"],
    ["er", "erDiagram\n  A ||--|{ B : has"],
    ["gantt", "gantt\n  title T\n  section S\n  a :a1, 2024-01-01, 1d"],
    ["pie", 'pie title P\n  "a" : 10'],
    ["mindmap", "mindmap\n  root((r))\n    a"],
  ])("accepts a valid %s diagram", async (_name, source) => {
    expect(await parseMermaid(source)).toEqual({ ok: true })
  }, 30_000)

  test("reports text that names no diagram type", async () => {
    const result = await parseMermaid("notadiagram\n  a --> b")
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error("unreachable")
    expect(result.raw).toContain("No diagram type detected")
  }, 30_000)

  test("works in a process with no DOM at all", async () => {
    const script = `
      const { parseMermaid } = await import(${JSON.stringify(
        new URL("./mermaid-parse.adapter.ts", import.meta.url).pathname,
      )})
      const broken = await parseMermaid(${JSON.stringify(KIOSK_DIAGRAM)})
      const fixed = await parseMermaid(${JSON.stringify(KIOSK_DIAGRAM_FIXED)})
      console.log(JSON.stringify({
        brokenOk: broken.ok,
        blamesLine6: !broken.ok && broken.raw.includes("line 6"),
        fixedOk: fixed.ok,
        hasDocument: typeof globalThis.document !== "undefined",
      }))
    `
    const proc = Bun.spawn(["bun", "-e", script], {
      cwd: new URL("../..", import.meta.url).pathname,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ])
    expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: "" })
    expect(JSON.parse(stdout.trim())).toEqual({
      brokenOk: false,
      blamesLine6: true,
      fixedOk: true,
      hasDocument: false,
    })
  }, 60_000)
})
