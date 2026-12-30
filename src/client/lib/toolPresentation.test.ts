import { describe, expect, test } from "vite-plus/test"
import { Map, Terminal, ToyBrick, UserRound, ListTodo } from "lucide-react"
import { normalizeToolCall } from "#shared/tools.ts"
import { toolActionsSummary, toolActivity, toolCategory, toolIcon, toolIconByName, toolRowParts, toolTitle } from "#client/lib/toolPresentation.ts"

describe("toolIcon", () => {
  test("is chosen by tool kind, so any provider spelling of a kind shares one icon", () => {
    const claude = normalizeToolCall({ toolName: "Bash", toolId: "1", input: { command: "ls" } })
    expect(toolIcon(claude)).toBe(Terminal)
    expect(toolIcon({ toolKind: "bash", toolName: "commandExecution" })).toBe(Terminal)
  })

  test("a subagent task gets the agent icon", () => {
    expect(toolIcon({ toolKind: "subagent_task", toolName: "Task" })).toBe(UserRound)
  })

  test("a tool name with no kind falls back to its own icon, then the default", () => {
    expect(toolIconByName("EnterPlanMode")).toBe(Map)
    expect(toolIconByName("Task")).toBe(ListTodo)
    expect(toolIconByName("SomethingNew")).toBe(ToyBrick)
  })
})

describe("toolCategory", () => {
  test("groups the task tools under one key and everything unlisted under other", () => {
    expect(toolCategory("task_create").key).toBe(toolCategory("task_list").key)
    expect(toolCategory("workflow").key).toBe("other")
  })
})

describe("toolActionsSummary", () => {
  test("reads as one sentence: each kind once, counted, in first-seen order", () => {
    expect(toolActionsSummary(["grep", "read_file", "glob", "read_file", "bash"])).toBe("Searched code, read 2 files, ran 1 command")
  })

  test("a single tool is still a sentence", () => {
    expect(toolActionsSummary(["edit_file"])).toBe("Edited 1 file")
    expect(toolActionsSummary(["mcp_generic", "workflow"])).toBe("Used 2 tools")
  })
})

describe("toolTitle and toolActivity", () => {
  test("title names the file relative to the workspace", () => {
    const tool = normalizeToolCall({ toolName: "Read", toolId: "1", input: { file_path: "/work/app/src/a.ts" } })
    expect(toolTitle(tool, "/work/app")).toBe("Read src/a.ts")
    expect(toolActivity(tool, "/work/app")).toBe("reading src/a.ts")
  })

  test("activity falls back to a generic label when the tool has no subject", () => {
    const tool = normalizeToolCall({ toolName: "Read", toolId: "1", input: {} })
    expect(toolActivity(tool, "/work/app")).toBe("reading file...")
  })

  test("a subagent title names the model it was asked to run on", () => {
    const tool = normalizeToolCall({ toolName: "Agent", toolId: "1", input: { subagent_type: "reviewer", model: "opus" } })
    expect(toolTitle(tool, null)).toBe("reviewer · opus")
  })

  test("an unrecognised tool is titled by its own name", () => {
    const tool = normalizeToolCall({ toolName: "Mystery", toolId: "1", input: {} })
    expect(toolTitle(tool, null)).toBe("Mystery")
    expect(toolActivity(tool, "")).toBe("running Mystery")
  })
})

describe("toolRowParts", () => {
  test("a file tool names the file, hints its folder and links to the file on disk", () => {
    const tool = normalizeToolCall({ toolName: "Read", toolId: "1", input: { file_path: "/work/app/src/lib/a.ts" } })
    expect(toolRowParts(tool, "/work/app")).toEqual({ verb: "Read", target: "a.ts", hint: "src/lib", link: { kind: "file", path: "/work/app/src/lib/a.ts" } })
  })

  test("a deleted file is named but not linked, because nothing is left to open", () => {
    const parts = toolRowParts({ toolKind: "delete_file", toolName: "Delete", input: { filePath: "/work/app/a.ts", content: "" } }, "/work/app")
    expect(parts).toEqual({ verb: "Deleted", target: "a.ts", hint: "", link: null })
  })

  test("a fetched page links to its web address, and only to an http or https one", () => {
    const fetched = normalizeToolCall({ toolName: "WebFetch", toolId: "1", input: { url: "https://example.com/docs" } })
    expect(toolRowParts(fetched, null)).toEqual({ verb: "Fetched", target: "example.com/docs", hint: "", link: { kind: "url", href: "https://example.com/docs" } })
    const scripted = normalizeToolCall({ toolName: "WebFetch", toolId: "2", input: { url: "javascript:alert(1)" } })
    expect(toolRowParts(scripted, null).link).toBeNull()
  })

  test("a command is titled by its description and has nothing to link", () => {
    const tool = normalizeToolCall({ toolName: "Bash", toolId: "1", input: { command: "bun install", description: "Install dependencies" } })
    expect(toolRowParts(tool, null)).toEqual({ verb: "Ran", target: "Install dependencies", hint: "", link: null })
  })
})
