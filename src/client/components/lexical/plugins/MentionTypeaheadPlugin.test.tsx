import { beforeEach, describe, expect, it } from "vite-plus/test"
import { act } from "react"
import { createHeadlessEditor } from "@lexical/headless"
import { $createParagraphNode, $createTextNode, $getRoot } from "lexical"
import { $createMentionNode, MentionNode } from "#client/components/lexical/nodes/MentionNode.tsx"
import {
  MentionMenuOption,
  MentionTypeaheadPlugin,
  NAMESPACE_PREVIEW_LIMIT,
  composeMentionOptions,
  createMentionArgs,
} from "#client/components/lexical/plugins/MentionTypeaheadPlugin.tsx"
import type { MentionOption } from "#client/components/lexical/plugins/MentionTypeaheadPlugin.tsx"
import type { ProjectSuggestion } from "#client/hooks/useProjectSuggestions.ts"
import type { SubagentSuggestion } from "#client/hooks/useSubagentSuggestions.ts"
import type { BeaconSuggestion } from "#client/hooks/useBeaconSuggestions.ts"
import type { ProjectPath } from "#client/hooks/useMentionSuggestions.ts"
import type { Subagent } from "#shared/types.ts"
import { defaultAppSettingsSnapshot } from "#server/app-settings.ts"
import { renderInComposer } from "#client/lib/testing/renderInComposer.tsx"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"

function makeSubagent(id: string, name: string, description?: string): Subagent {
  return { id, name, description } as unknown as Subagent
}


function buildEditor() {
  return createHeadlessEditor({
    namespace: "test-mention-plugin",
    nodes: [MentionNode],
    onError: (e: Error) => {
      throw e
    },
  })
}


describe("MentionMenuOption — agent", () => {
  it("derives a stable key from agent id", () => {
    const data: MentionOption = {
      kind: "agent",
      subagent: makeSubagent("sub-123", "builder", "A builder subagent"),
    }
    const option = new MentionMenuOption(data)
    expect(option.key).toBe("agent:sub-123")
    expect(option.data.kind).toBe("agent")
  })

  it("stores subagent data intact", () => {
    const subagent = makeSubagent("abc", "my-agent")
    const option = new MentionMenuOption({ kind: "agent", subagent })
    if (option.data.kind !== "agent") throw new Error("expected agent")
    expect(option.data.subagent.name).toBe("my-agent")
    expect(option.data.subagent.id).toBe("abc")
  })
})

describe("MentionMenuOption — path", () => {
  it("derives a stable key for a file path", () => {
    const data: MentionOption = {
      kind: "path",
      path: { path: "src/server/agent.ts", kind: "file" },
    }
    const option = new MentionMenuOption(data)
    expect(option.key).toBe("path:file:src/server/agent.ts")
    expect(option.data.kind).toBe("path")
  })

  it("derives a stable key for a directory path", () => {
    const data: MentionOption = {
      kind: "path",
      path: { path: "src/server/", kind: "dir" },
    }
    const option = new MentionMenuOption(data)
    expect(option.key).toBe("path:dir:src/server/")
  })

  it("stores path data intact", () => {
    const data: MentionOption = {
      kind: "path",
      path: { path: "README.md", kind: "file" },
    }
    const option = new MentionMenuOption(data)
    if (option.data.kind !== "path") throw new Error("expected path")
    expect(option.data.path.path).toBe("README.md")
    expect(option.data.path.kind).toBe("file")
  })
})


describe("MentionNode wire-form text — agent (insertion target)", () => {
  it("inserted agent node serialises to @agent/<name>", () => {
    const editor = buildEditor()
    let text = ""

    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const para = $createParagraphNode()
        const node = $createMentionNode({
          mentionKind: "agent",
          value: "builder",
          label: "builder",
        })
        para.append(node)
        root.append(para)
        text = node.getTextContent()
      },
      { discrete: true },
    )

    expect(text).toBe("@agent/builder")
  })

  it("agent node value is used as both value and label", () => {
    const editor = buildEditor()
    let exported: { value: string; label: string; mentionKind: string } | null = null

    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const para = $createParagraphNode()
        const node = $createMentionNode({
          mentionKind: "agent",
          value: "researcher",
          label: "researcher",
        })
        para.append(node)
        root.append(para)
        exported = node.exportJSON()
      },
      { discrete: true },
    )

    expect(exported!.mentionKind).toBe("agent")
    expect(exported!.value).toBe("researcher")
    expect(exported!.label).toBe("researcher")
  })
})

describe("MentionNode wire-form text — path (insertion target)", () => {
  it("inserted path node serialises to @<path>", () => {
    const editor = buildEditor()
    let text = ""

    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const para = $createParagraphNode()
        const node = $createMentionNode({
          mentionKind: "path",
          value: "src/client/index.ts",
          label: "src/client/index.ts",
        })
        para.append(node)
        root.append(para)
        text = node.getTextContent()
      },
      { discrete: true },
    )

    expect(text).toBe("@src/client/index.ts")
  })

  it("path node value matches the raw path from the suggestion", () => {
    const editor = buildEditor()
    let exported: { value: string; mentionKind: string } | null = null

    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const para = $createParagraphNode()
        const node = $createMentionNode({
          mentionKind: "path",
          value: "docs/README.md",
          label: "docs/README.md",
        })
        para.append(node)
        root.append(para)
        exported = node.exportJSON()
      },
      { discrete: true },
    )

    expect(exported!.mentionKind).toBe("path")
    expect(exported!.value).toBe("docs/README.md")
  })
})


function mentionMenu(): Element | null {
  return document.querySelector('[role="listbox"][aria-label="Mentions"]')
}

function menuOptions(): Element[] {
  return [...(mentionMenu()?.querySelectorAll('[role="option"]') ?? [])]
}

const BUILDER: Subagent = {
  id: "sub-builder",
  name: "builder",
  provider: "claude",
  model: "claude-opus-4-7",
  modelOptions: { reasoningEffort: "high", contextWindow: "200k" },
  systemPrompt: "",
  contextScope: "previous-assistant-reply",
  triggerMode: "auto",
  createdAt: 0,
  updatedAt: 0,
}

describe("MentionTypeaheadPlugin", () => {
  beforeEach(() => {
    useAppSettingsStore.getState().setFromServer({ ...defaultAppSettingsSnapshot(), subagents: [BUILDER] })
  })

  it.each(["@", "@agent/bui", "hello @", "hello @agent/bui"])("offers matching mentions after typing `%s`", async (typed) => {
    const { type } = await renderInComposer(<MentionTypeaheadPlugin projectId="p1" />)
    await type(typed)
    expect(menuOptions().map((option) => option.textContent)).toEqual(["agent/builder"])
  })

  it.each([
    ["the @ is inside a word", "me@agent/bui"],
    ["a space ended the token", "@agent/bui now"],
  ])("offers nothing when %s", async (_when, typed) => {
    const { type } = await renderInComposer(<MentionTypeaheadPlugin projectId="p1" />)
    await type(typed)
    expect(mentionMenu()).toBeNull()
  })

  it("replaces the typed token with the picked mention and keeps the text before it", async () => {
    const { editor, type } = await renderInComposer(<MentionTypeaheadPlugin projectId="p1" />)
    await type("hello @agent/bui")
    await act(async () => {
      menuOptions()[0]?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }))
    })

    expect(editor.read(() => $getRoot().getTextContent())).toBe("hello @agent/builder ")
    expect(mentionMenu()).toBeNull()
  })
})

describe("MentionMenuOption — project", () => {
  const project = {
    kind: "project" as const,
    projectId: "proj-9",
    slug: "wiki",
    title: "wiki",
    localPath: "/home/cuong/repo/wiki",
  }

  it("derives a stable key from the project id", () => {
    const option = new MentionMenuOption({ kind: "project", project })
    expect(option.key).toBe("project:proj-9")
  })

  it("builds a mention node carrying the slug as the wire value", () => {
    const args = createMentionArgs({ kind: "project", project })
    expect(args).toEqual({
      mentionKind: "project",
      value: "wiki",
      label: "project/wiki",
    })
  })

  it("serializes into the message as @project/<slug>", () => {
    const editor = buildEditor()
    let text = ""
    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const para = $createParagraphNode()
        para.append($createTextNode("look at "))
        para.append($createMentionNode(createMentionArgs({ kind: "project", project })))
        root.append(para)
        text = root.getTextContent()
      },
      { discrete: true },
    )
    expect(text).toBe("look at @project/wiki")
  })
})

describe("composeMentionOptions", () => {
  function agents(count: number): SubagentSuggestion[] {
    return Array.from({ length: count }, (_, i) => ({
      kind: "agent" as const,
      subagent: makeSubagent(`sub-${i}`, `agent-${i}`),
    }))
  }

  function projects(count: number): ProjectSuggestion[] {
    return Array.from({ length: count }, (_, i) => ({
      kind: "project" as const,
      projectId: `proj-${i}`,
      slug: `repo-${i}`,
      title: `repo-${i}`,
      localPath: `/home/cuong/repo/repo-${i}`,
    }))
  }

  function beacons(count: number): BeaconSuggestion[] {
    return Array.from({ length: count }, (_, i) => ({
      kind: "beacon" as const,
      beaconId: `beacon-${i}`,
      handle: `box-${i}`,
      alias: null,
      hostname: `Box ${i}`,
    }))
  }

  function paths(count: number): ProjectPath[] {
    return Array.from({ length: count }, (_, i) => ({
      path: `file-${i}.ts`,
      kind: "file" as const,
    }))
  }

  it("keeps agents and paths visible on a bare @ when many projects exist", () => {
    const options = composeMentionOptions({
      query: "",
      agents: agents(5),
      projects: projects(8),
      beacons: [],
      paths: paths(4),
    })
    expect(options.map((option) => option.kind)).toEqual([
      "agent", "agent", "agent",
      "project", "project", "project",
      "path", "path", "path", "path",
    ])
  })

  it("lists every project once @project/ is typed", () => {
    const options = composeMentionOptions({
      query: "project/",
      agents: [],
      projects: projects(NAMESPACE_PREVIEW_LIMIT + 5),
      beacons: [],
      paths: [],
    })
    expect(options).toHaveLength(NAMESPACE_PREVIEW_LIMIT + 5)
  })

  it("lists every agent once @agent/ is typed", () => {
    const options = composeMentionOptions({
      query: "agent/",
      agents: agents(NAMESPACE_PREVIEW_LIMIT + 5),
      projects: [],
      beacons: [],
      paths: [],
    })
    expect(options).toHaveLength(NAMESPACE_PREVIEW_LIMIT + 5)
  })

  it("leaves a group the query already narrowed uncapped", () => {
    const options = composeMentionOptions({
      query: "repo",
      agents: [],
      projects: projects(5),
      beacons: [],
      paths: paths(2),
    })
    expect(options.filter((option) => option.kind === "project")).toHaveLength(5)
  })

  it("previews beacons on a bare @ and lists them all under the beacon/ namespace", () => {
    const preview = composeMentionOptions({ query: "", agents: [], projects: [], beacons: beacons(6), paths: [] })
    expect(preview.filter((option) => option.kind === "beacon")).toHaveLength(NAMESPACE_PREVIEW_LIMIT)

    const listed = composeMentionOptions({ query: "beacon/", agents: [], projects: [], beacons: beacons(6), paths: [] })
    expect(listed.filter((option) => option.kind === "beacon")).toHaveLength(6)
  })

  it("inserts a beacon pick as an @beacon/<handle> mention", () => {
    const [option] = composeMentionOptions({ query: "beacon/", agents: [], projects: [], beacons: beacons(1), paths: [] })
    if (option === undefined) throw new Error("expected a beacon option")
    expect(createMentionArgs(option)).toEqual({ mentionKind: "beacon", value: "box-0", label: "beacon/box-0" })
  })
})
