import { describe, expect, test } from "vite-plus/test"
import { GLOBAL_PROMPT_APPEND_MAX_CHARS } from "#shared/app-settings-types.ts"
import { WORKSPACE_HARNESS } from "#shared/harness-profile.ts"
import type { ChatRecord, ProjectRecord, StackRecord } from "#server/events.ts"
import {
  buildAddProjectToStackEvent,
  buildArchiveChatEvent,
  buildChatProviderEvent,
  buildChatReadStateEvent,
  buildChatSourceHashEvent,
  buildCompactFailuresEvent,
  buildCreateChatEvent,
  buildCreateStackEvent,
  buildEnqueueMessageResult,
  buildOpenProjectResult,
  buildPendingForkSessionTokenEvent,
  buildPlanModeEvent,
  buildRemoveProjectEvent,
  buildRemoveProjectFromStackEvent,
  buildRemoveQueuedMessageEvent,
  buildRemoveStackEvent,
  buildRenameStackEvent,
  buildRenameChatEvent,
  buildResolveToolRequestEvent,
  buildSetProjectInstructionsEvent,
  buildSetChatPinEvent,
  buildSetProjectStarEvent,
  buildSetStackInstructionsEvent,
  buildTurnCancelledEvent,
  buildTurnFailedEvent,
  buildTurnStartedEvent,
  computeNewSidebarOrder,
} from "#server/event-store-write-ops.ts"


const TS = 1_700_000_000_000

function makeChat(overrides?: Partial<ChatRecord>): ChatRecord {
  return {
    id: "chat-1",
    projectId: "proj-1",
    title: "Chat One",
    createdAt: TS,
    updatedAt: TS,
    unread: false,
    provider: null,
    planMode: false,
    sessionTokensByProvider: {},
    sourceHash: null,
    pendingForkSessionToken: null,
    hasMessages: false,
    lastTurnOutcome: null,
    ...overrides,
  }
}

function makeStack(overrides?: Partial<StackRecord>): StackRecord {
  return {
    id: "stack-1",
    title: "Stack One",
    projectIds: ["proj-1", "proj-2"],
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  }
}

function makeProject(id: string): ProjectRecord {
  return { id, localPath: `/tmp/${id}`, title: id, createdAt: TS, updatedAt: TS }
}

function makeProjectsById(ids: string[] = ["proj-1", "proj-2"]): Map<string, ProjectRecord> {
  return new Map(ids.map((id) => [id, makeProject(id)]))
}


describe("buildOpenProjectResult", () => {
  test("returns existing project when already known", () => {
    const existing = makeProject("proj-1")
    const state = {
      projectsById: new Map([["proj-1", existing]]),
      projectIdsByPath: new Map([[existing.localPath, "proj-1"]]),
    }
    const result = buildOpenProjectResult(state, "/tmp/proj-1", WORKSPACE_HARNESS, () => null)
    expect(result.kind).toBe("existing")
    if (result.kind === "existing") {
      expect(result.project).toBe(existing)
    }
  })

  test("returns new event for unknown path", () => {
    const state = {
      projectsById: new Map<string, ProjectRecord>(),
      projectIdsByPath: new Map<string, string>(),
    }
    const result = buildOpenProjectResult(state, "/tmp/new-project", WORKSPACE_HARNESS, () => null, "My Project")
    expect(result.kind).toBe("new")
    if (result.kind === "new") {
      expect(result.event.type).toBe("project_opened")
      expect(result.event.title).toBe("My Project")
    }
  })

  test("uses path basename when no title given", () => {
    const state = {
      projectsById: new Map<string, ProjectRecord>(),
      projectIdsByPath: new Map<string, string>(),
    }
    const result = buildOpenProjectResult(state, "/home/user/my-repo", WORKSPACE_HARNESS, () => null)
    expect(result.kind).toBe("new")
    if (result.kind === "new") {
      expect(result.event.title).toBe("my-repo")
    }
  })
})


describe("buildRemoveProjectEvent", () => {
  test("throws if project not found", () => {
    expect(() => buildRemoveProjectEvent(new Map(), "missing")).toThrow()
  })
})


describe("buildSetProjectStarEvent", () => {
  test("returns project_star_set event with starredAt when starring", () => {
    const projectsById = new Map([["proj-1", makeProject("proj-1")]])
    const event = buildSetProjectStarEvent(projectsById, "proj-1", true)
    expect(event.type).toBe("project_star_set")
    if (event.type === "project_star_set") {
      expect(event.starredAt).toBeGreaterThan(0)
    }
  })

  test("returns null starredAt when unstarring", () => {
    const projectsById = new Map([["proj-1", makeProject("proj-1")]])
    const event = buildSetProjectStarEvent(projectsById, "proj-1", false)
    if (event.type === "project_star_set") {
      expect(event.starredAt).toBeNull()
    }
  })
})


describe("computeNewSidebarOrder", () => {
  test("returns null when order is unchanged", () => {
    const projectsById = makeProjectsById(["proj-1", "proj-2"])
    const result = computeNewSidebarOrder(projectsById, ["proj-1", "proj-2"], ["proj-1", "proj-2"])
    expect(result).toBeNull()
  })

  test("returns new order when changed", () => {
    const projectsById = makeProjectsById(["proj-1", "proj-2"])
    const result = computeNewSidebarOrder(projectsById, ["proj-1", "proj-2"], ["proj-2", "proj-1"])
    expect(result).toEqual(["proj-2", "proj-1"])
  })

  test("filters out deleted and unknown projects", () => {
    const projectsById = new Map([
      ["proj-1", makeProject("proj-1")],
      ["proj-deleted", { ...makeProject("proj-deleted"), deletedAt: TS }],
    ])
    const result = computeNewSidebarOrder(projectsById, [], ["proj-1", "proj-deleted", "unknown"])
    expect(result).toEqual(["proj-1"])
  })

  test("deduplicates", () => {
    const projectsById = makeProjectsById(["proj-1", "proj-2"])
    const result = computeNewSidebarOrder(projectsById, [], ["proj-1", "proj-1", "proj-2"])
    expect(result).toEqual(["proj-1", "proj-2"])
  })
})


describe("buildCreateStackEvent", () => {
  test("throws when title is blank", () => {
    const state = { projectsById: makeProjectsById(), stacksById: new Map<string, StackRecord>() }
    expect(() => buildCreateStackEvent(state, "  ", ["proj-1", "proj-2"])).toThrow()
  })
})

describe("buildRenameStackEvent", () => {
  test("returns null when title unchanged", () => {
    const stacksById = new Map([["stack-1", makeStack()]])
    expect(buildRenameStackEvent(stacksById, "stack-1", "Stack One")).toBeNull()
  })
})

describe("buildSetProjectInstructionsEvent", () => {
  test("returns the event with trimmed instructions", () => {
    const projectsById = makeProjectsById()
    const event = buildSetProjectInstructionsEvent(projectsById, "proj-1", "  never edit generated/  ")
    expect(event?.type).toBe("project_instructions_set")
    if (event?.type === "project_instructions_set") {
      expect(event.instructions).toBe("never edit generated/")
    }
  })

  test("returns null when unchanged", () => {
    const projectsById = new Map([["proj-1", { ...makeProject("proj-1"), instructions: "keep" }]])
    expect(buildSetProjectInstructionsEvent(projectsById, "proj-1", " keep ")).toBeNull()
  })

  test("returns null when clearing an already-absent value", () => {
    expect(buildSetProjectInstructionsEvent(makeProjectsById(), "proj-1", "   ")).toBeNull()
  })

  test("clears with an empty string when a value is present", () => {
    const projectsById = new Map([["proj-1", { ...makeProject("proj-1"), instructions: "old" }]])
    const event = buildSetProjectInstructionsEvent(projectsById, "proj-1", "  ")
    expect(event?.type).toBe("project_instructions_set")
    if (event?.type === "project_instructions_set") expect(event.instructions).toBe("")
  })

  test("throws when the project is missing or deleted", () => {
    expect(() => buildSetProjectInstructionsEvent(makeProjectsById(), "nope", "x")).toThrow()
    const deleted = new Map([["proj-1", { ...makeProject("proj-1"), deletedAt: TS }]])
    expect(() => buildSetProjectInstructionsEvent(deleted, "proj-1", "x")).toThrow()
  })

  test("throws when over the shared prompt cap", () => {
    const projectsById = makeProjectsById()
    const tooLong = "x".repeat(GLOBAL_PROMPT_APPEND_MAX_CHARS + 1)
    expect(() => buildSetProjectInstructionsEvent(projectsById, "proj-1", tooLong)).toThrow()
    const atCap = "x".repeat(GLOBAL_PROMPT_APPEND_MAX_CHARS)
    expect(buildSetProjectInstructionsEvent(projectsById, "proj-1", atCap)).not.toBeNull()
  })
})

describe("buildSetStackInstructionsEvent", () => {
  test("returns the event with trimmed instructions", () => {
    const stacksById = new Map([["stack-1", makeStack()]])
    const event = buildSetStackInstructionsEvent(stacksById, "stack-1", "  api is upstream of web  ")
    expect(event?.type).toBe("stack_instructions_set")
    if (event?.type === "stack_instructions_set") {
      expect(event.instructions).toBe("api is upstream of web")
    }
  })

  test("returns null when unchanged", () => {
    const stacksById = new Map([["stack-1", makeStack({ instructions: "same" })]])
    expect(buildSetStackInstructionsEvent(stacksById, "stack-1", "same")).toBeNull()
  })

  test("throws when the stack is missing or deleted", () => {
    const stacksById = new Map([["stack-1", makeStack({ deletedAt: TS })]])
    expect(() => buildSetStackInstructionsEvent(stacksById, "stack-1", "x")).toThrow()
    expect(() => buildSetStackInstructionsEvent(new Map(), "stack-1", "x")).toThrow()
  })

  test("throws when over the shared prompt cap", () => {
    const stacksById = new Map([["stack-1", makeStack()]])
    const tooLong = "x".repeat(GLOBAL_PROMPT_APPEND_MAX_CHARS + 1)
    expect(() => buildSetStackInstructionsEvent(stacksById, "stack-1", tooLong)).toThrow()
  })
})

describe("buildRemoveStackEvent", () => {
  test("returns null if already deleted", () => {
    const stacksById = new Map([["stack-1", makeStack({ deletedAt: TS })]])
    expect(buildRemoveStackEvent(stacksById, "stack-1")).toBeNull()
  })
})

describe("buildAddProjectToStackEvent", () => {
  test("returns null if project already in stack", () => {
    const state = {
      projectsById: makeProjectsById(["proj-1", "proj-2"]),
      stacksById: new Map([["stack-1", makeStack({ projectIds: ["proj-1", "proj-2"] })]]),
    }
    expect(buildAddProjectToStackEvent(state, "stack-1", "proj-1")).toBeNull()
  })
})

describe("buildRemoveProjectFromStackEvent", () => {
  test("returns null if project not in stack", () => {
    const stacksById = new Map([["stack-1", makeStack({ projectIds: ["proj-1", "proj-2"] })]])
    expect(buildRemoveProjectFromStackEvent(stacksById, "stack-1", "proj-99")).toBeNull()
  })
})


describe("buildCreateChatEvent", () => {
  test("builds chat_created event", () => {
    const state = { projectsById: makeProjectsById(), stacksById: new Map<string, StackRecord>() }
    const event = buildCreateChatEvent(state, "proj-1")
    expect(event.type).toBe("chat_created")
    expect(event.chatId).toBeDefined()
    if (event.type === "chat_created") {
      expect(event.projectId).toBe("proj-1")
    }
  })

  test("throws when project not found", () => {
    const state = { projectsById: new Map<string, ProjectRecord>(), stacksById: new Map<string, StackRecord>() }
    expect(() => buildCreateChatEvent(state, "missing")).toThrow()
  })

  test("enforces one primary and a non-empty worktreePath without a stackId", () => {
    const state = { projectsById: makeProjectsById(), stacksById: new Map<string, StackRecord>() }
    expect(() =>
      buildCreateChatEvent(state, "proj-1", {
        stackBindings: [{ projectId: "proj-1", worktreePath: "/tmp/a", role: "additional" }],
      }),
    ).toThrow()
    expect(() =>
      buildCreateChatEvent(state, "proj-1", {
        stackBindings: [{ projectId: "proj-1", worktreePath: "  ", role: "primary" }],
      }),
    ).toThrow()
    expect(() =>
      buildCreateChatEvent(state, "proj-1", {
        stackBindings: [{ projectId: "proj-2", worktreePath: "/tmp/a", role: "primary" }],
      }),
    ).toThrow()
  })
})

describe("buildRenameChatEvent", () => {
  test("returns null if title unchanged", () => {
    const chatsById = new Map([["chat-1", makeChat({ title: "Same" })]])
    expect(buildRenameChatEvent(chatsById, "chat-1", "Same")).toBeNull()
  })

  test("returns null if title is blank", () => {
    const chatsById = new Map([["chat-1", makeChat()]])
    expect(buildRenameChatEvent(chatsById, "chat-1", "   ")).toBeNull()
  })

  test("returns event when title changed", () => {
    const chatsById = new Map([["chat-1", makeChat()]])
    const event = buildRenameChatEvent(chatsById, "chat-1", "New Name")
    expect(event?.type).toBe("chat_renamed")
  })
})

describe("buildArchiveChatEvent / buildUnarchiveChatEvent", () => {
  test("throws if chat not found", () => {
    expect(() => buildArchiveChatEvent(new Map(), "missing")).toThrow()
  })
})

describe("buildSetChatPinEvent", () => {
  test("returns chat_pin_set with pinnedAt when pinning and null when unpinning", () => {
    const chatsById = new Map([["chat-1", makeChat()]])
    const pinned = buildSetChatPinEvent(chatsById, "chat-1", true)
    const unpinned = buildSetChatPinEvent(chatsById, "chat-1", false)
    expect(pinned.type).toBe("chat_pin_set")
    if (pinned.type === "chat_pin_set") expect(pinned.pinnedAt).toBe(pinned.timestamp)
    if (unpinned.type === "chat_pin_set") expect(unpinned.pinnedAt).toBeNull()
  })

  test("throws if chat not found", () => {
    expect(() => buildSetChatPinEvent(new Map(), "missing", true)).toThrow()
  })
})

describe("buildChatProviderEvent", () => {
  test("returns null if provider unchanged", () => {
    const chatsById = new Map([["chat-1", makeChat({ provider: "claude" })]])
    expect(buildChatProviderEvent(chatsById, "chat-1", "claude")).toBeNull()
  })
})

describe("buildPlanModeEvent", () => {
  test("returns null if planMode unchanged", () => {
    const chatsById = new Map([["chat-1", makeChat({ planMode: false })]])
    expect(buildPlanModeEvent(chatsById, "chat-1", false)).toBeNull()
  })
})

describe("buildCompactFailuresEvent", () => {
  test("returns null if count unchanged", () => {
    const chatsById = new Map([["chat-1", makeChat({ compactFailureCount: 0 })]])
    expect(buildCompactFailuresEvent(chatsById, "chat-1", 0)).toBeNull()
  })
})

describe("buildChatReadStateEvent", () => {
  test("returns null if unread unchanged", () => {
    const chatsById = new Map([["chat-1", makeChat({ unread: false })]])
    expect(buildChatReadStateEvent(chatsById, "chat-1", false)).toBeNull()
  })

  test("returns event when unread changes", () => {
    const chatsById = new Map([["chat-1", makeChat({ unread: false })]])
    expect(buildChatReadStateEvent(chatsById, "chat-1", true)?.type).toBe("chat_read_state_set")
  })
})

describe("buildChatSourceHashEvent", () => {
  test("returns null if sourceHash unchanged", () => {
    const chatsById = new Map([["chat-1", makeChat({ sourceHash: "abc" })]])
    expect(buildChatSourceHashEvent(chatsById, "chat-1", "abc")).toBeNull()
  })

  test("returns event when sourceHash changes", () => {
    const chatsById = new Map([["chat-1", makeChat({ sourceHash: null })]])
    expect(buildChatSourceHashEvent(chatsById, "chat-1", "abc")?.type).toBe("chat_source_hash_set")
  })
})


describe("buildEnqueueMessageResult", () => {
  test("builds event and queuedMessage with generated id", () => {
    const chatsById = new Map([["chat-1", makeChat()]])
    const { event, queuedMessage } = buildEnqueueMessageResult(chatsById, "chat-1", {
      content: "hello",
      attachments: [],
      provider: "claude",
      model: "claude-3-5-sonnet",
    })
    expect(event.type).toBe("queued_message_enqueued")
    expect(queuedMessage.id).toBeDefined()
    expect(queuedMessage.content).toBe("hello")
  })

  test("uses provided id if given", () => {
    const chatsById = new Map([["chat-1", makeChat()]])
    const { queuedMessage } = buildEnqueueMessageResult(chatsById, "chat-1", {
      id: "fixed-id",
      content: "hello",
      attachments: [],
      provider: "claude",
      model: "claude-3-5-sonnet",
    })
    expect(queuedMessage.id).toBe("fixed-id")
  })

  test("carries every dispatch field through to the persisted message", () => {
    const chatsById = new Map([["chat-1", makeChat()]])
    const dispatch = {
      content: "hello",
      attachments: [],
      provider: "claude" as const,
      model: "claude-3-5-sonnet",
      planMode: true,
      autoContinue: { scheduleId: "sched-1" },
      cronRun: { jobId: "cron-abc", runId: "run-1", originChatId: "chat-1" },
    }
    const { event, queuedMessage } = buildEnqueueMessageResult(chatsById, "chat-1", dispatch)

    for (const key of Object.keys(dispatch) as Array<keyof typeof dispatch>) {
      expect([key, queuedMessage[key]]).toEqual([key, dispatch[key]])
    }
    expect(event.type).toBe("queued_message_enqueued")
    if (event.type === "queued_message_enqueued") {
      expect(event.message.cronRun).toEqual(dispatch.cronRun)
    }
  })
})

describe("buildRemoveQueuedMessageEvent", () => {
  test("throws if message not found", () => {
    const chatsById = new Map([["chat-1", makeChat()]])
    const empty = new Map<string, { id: string; content: string; attachments: []; createdAt: number; provider: "claude"; model: string }[]>()
    expect(() => buildRemoveQueuedMessageEvent(chatsById, empty, "chat-1", "missing")).toThrow()
  })
})


describe("buildTurnStartedEvent", () => {
  test("throws if chat not found", () => {
    expect(() => buildTurnStartedEvent(new Map(), "missing")).toThrow()
  })
})

describe("buildTurnFailedEvent", () => {
  test("builds turn_failed with error", () => {
    const chatsById = new Map([["chat-1", makeChat()]])
    const event = buildTurnFailedEvent(chatsById, "chat-1", "some error")
    expect(event.type).toBe("turn_failed")
    if (event.type === "turn_failed") {
      expect(event.error).toBe("some error")
    }
  })
})

describe("buildTurnCancelledEvent", () => {
  test("builds turn_cancelled", () => {
    const chatsById = new Map([["chat-1", makeChat()]])
    expect(buildTurnCancelledEvent(chatsById, "chat-1").type).toBe("turn_cancelled")
  })
})

describe("buildPendingForkSessionTokenEvent", () => {
  test("returns null if token unchanged (both null)", () => {
    const chatsById = new Map([["chat-1", makeChat({ pendingForkSessionToken: null })]])
    expect(buildPendingForkSessionTokenEvent(chatsById, "chat-1", null)).toBeNull()
  })
})


describe("buildResolveToolRequestEvent", () => {
  test("throws if id unknown", () => {
    expect(() =>
      buildResolveToolRequestEvent(new Map(), "unknown", { status: "answered", resolvedAt: TS }),
    ).toThrow()
  })
})
