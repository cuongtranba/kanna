import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { afterEach, describe, expect, test } from "vite-plus/test"
import type { ChatAttachment } from "#shared/types.ts"
import { CLOUD_ENVIRONMENT_ID, defaultRunEnvironment, LOCAL_ENVIRONMENT_ID } from "#shared/run-environments/settings.ts"
import type { AgentCoordinator } from "#server/agent-coordinator.ts"
import { resolveChatCwd } from "#server/claude-session-config.ts"
import { decodeClaudeSessionRecord } from "#server/claude-session-decode.ts"
import type { ClaudeSessionRecord } from "#server/claude-session-types.ts"
import type { CloudCli, CloudTranscript } from "#server/cloud-runs/cloud-cli.ts"
import { CloudRuns } from "#server/cloud-runs/cloud-runs.ts"
import { EventStore } from "#server/event-store.ts"
import { InMemoryStorageBackend } from "#server/test-helpers/in-memory-storage.ts"
import { createOfflineCoordinator } from "#server/test-helpers/offline-coordinator.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"
import { git, makeTempRepo } from "#server/test-helpers/worktree-repo.ts"

const GITHUB_URL = "https://github.com/acme/widgets.git"
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "kanna-cloud-"))
  cleanups.push(() => { rmSync(dir, { recursive: true, force: true }) })
  return dir
}

class FakeClaudeCloud implements CloudCli {
  readonly prompts: string[] = []
  failure: string | null = null
  transcriptRefusal: string | null = null
  transcriptReads = 0
  private readonly said: ClaudeSessionRecord[] = []
  private readonly checkout = tempDir()

  constructor(private readonly remote: string) {}

  async createSession({ prompt }: { prompt: string }) {
    if (this.failure !== null) throw new Error(this.failure)
    this.prompts.push(prompt)
    git(this.checkout, "clone", "-q", this.remote, "work")
    return { sessionId: "session_fake", url: "https://claude.ai/code/session_fake" }
  }

  async sendMessage({ text }: { text: string }) {
    this.prompts.push(text)
  }

  async bringHere() {
    return "teleported-session"
  }

  async readTranscript(): Promise<CloudTranscript> {
    this.transcriptReads += 1
    if (this.transcriptRefusal !== null) return { kind: "unavailable", reason: this.transcriptRefusal }
    return { kind: "records", records: [...this.said], resumeAt: null }
  }

  private record(type: "user" | "assistant", content: string | { type: string; [key: string]: string }[]) {
    const record = decodeClaudeSessionRecord({ type, uuid: `said-${this.said.length}`, message: { role: type, content } })
    if (record) this.said.push(record)
  }

  hears(prompt: string) {
    this.record("user", prompt)
  }

  says(text: string) {
    this.record("assistant", [{ type: "text", text }])
  }

  runs(toolId: string, output: string) {
    this.record("assistant", [{ type: "tool_use", id: toolId, name: "Bash" }])
    this.record("user", [{ type: "tool_result", tool_use_id: toolId, content: output }])
  }

  push(file: string | null, message: string, ownBranch?: string) {
    const work = join(this.checkout, "work")
    const wanted = /git checkout (\S+)\./u.exec(this.prompts.at(-1) ?? "")?.[1] ?? ""
    git(work, "fetch", "-q", "origin")
    git(work, "checkout", "-q", "-B", ownBranch ?? wanted, `origin/${wanted}`)
    if (file !== null) {
      writeFileSync(join(work, file), `${file}\n`)
      git(work, "add", file)
    }
    git(work, "-c", "user.name=Claude", "-c", "user.email=claude@example.com", "commit", "-q", "--allow-empty", "-m", message)
    git(work, "push", "-q", "origin", ownBranch ?? wanted)
  }

  handBack(status: string, reply: string, ownBranch?: string) {
    const runId = /Kanna-Run-Id: (\S+)/u.exec(this.prompts.at(-1) ?? "")?.[1] ?? ""
    this.push(null, `Wrap up\n\n${reply}\n\nKanna-Run-Id: ${runId}\nKanna-Run-Status: ${status}\nKanna-Run-Summary: short`, ownBranch)
  }
}

async function openWorld() {
  const repo = makeTempRepo()
  const remote = tempDir()
  cleanups.push(repo.cleanup, () => {
    rmSync(join(dirname(repo.dir), ".kanna-worktrees", basename(repo.dir)), { recursive: true, force: true })
  })
  git(remote, "init", "-q", "--bare", "-b", "main")
  git(repo.dir, "remote", "add", "origin", GITHUB_URL)
  git(repo.dir, "config", `url.${remote}.insteadOf`, GITHUB_URL)
  git(repo.dir, "push", "-q", "origin", "main")

  const storage = new InMemoryStorageBackend()
  const cloud = new FakeClaudeCloud(remote)
  const localStarts: string[] = []

  async function startKanna() {
    const store = new EventStore("/virtual-cloud-runs", storage)
    await store.initialize()
    const coordinator: AgentCoordinator = createOfflineCoordinator({
      store,
      onStateChange: () => {},
      getAppSettingsSnapshot: () => ({ runEnvironments: [defaultRunEnvironment("local"), defaultRunEnvironment("cloud")] }),
      startClaudeSession: async ({ chatId }) => {
        localStarts.push(chatId ?? "")
        throw new Error("no local agent in this test")
      },
      cloudRuns: new CloudRuns({
        store,
        cli: cloud,
        now: Date.now,
        wait: () => new Promise((resolve) => { setImmediate(resolve) }),
      }),
    })
    cleanups.push(async () => {
      for (const { chatId } of coordinator.runs.runningRuns()) await coordinator.cancel(chatId)
      await coordinator.dispose()
    })
    return { store, coordinator }
  }

  const { store, coordinator } = await startKanna()
  const project = await store.openProject(repo.dir)
  const chat = await store.createChat(project.id)
  return { repo, cloud, store, coordinator, chatId: chat.id, localStarts, startKanna }
}

function attachedFile(name: string, content: string): ChatAttachment {
  const absolutePath = join(tempDir(), name)
  writeFileSync(absolutePath, content)
  return {
    id: name,
    kind: "file",
    displayName: name,
    absolutePath,
    relativePath: `./.kanna/uploads/${name}`,
    contentUrl: `/uploads/${name}`,
    mimeType: "text/plain",
    size: content.length,
  }
}

function send(coordinator: AgentCoordinator, chatId: string, content: string, attachments: ChatAttachment[] = []) {
  return coordinator.send({
    type: "chat.send",
    chatId,
    content,
    attachments,
    provider: "claude",
    model: "claude-opus-4-5",
    environmentId: CLOUD_ENVIRONMENT_ID,
  })
}

function spoken(store: EventStore, chatId: string): string {
  return store.getMessages(chatId).flatMap((entry) => {
    if (entry.kind === "assistant_text") return [entry.text]
    if (entry.kind === "status") return [entry.status]
    if (entry.kind === "result" && entry.isError) return [entry.result]
    return []
  }).join("\n")
}

describe("cloud runs", () => {
  test("a cloud run brings its commits, diff and reply into the chat and frees its slot, with no local agent", async () => {
    const { cloud, store, coordinator, chatId, localStarts } = await openWorld()

    await send(coordinator, chatId, "add a greeting")
    expect(coordinator.runs.runningRuns()).toMatchObject([{ chatId, environmentId: CLOUD_ENVIRONMENT_ID }])
    cloud.push("greeting.txt", "Add the greeting")
    cloud.handBack("done", "I added greeting.txt.")
    await waitFor(() => !coordinator.hasActiveTurn(chatId))

    const text = spoken(store, chatId)
    expect(text).toContain("Add the greeting")
    expect(text).toContain("I added greeting.txt.")
    expect(text).toContain("+greeting.txt")
    expect(store.getChat(chatId)?.lastTurnOutcome).toBe("success")
    expect(coordinator.runs.runningRuns()).toEqual([])
    expect(localStarts).toEqual([])
  })

  test("what the cloud session says and runs reaches the chat while it still works, once each, without the prompt Kanna sent", async () => {
    const { cloud, store, coordinator, chatId, startKanna } = await openWorld()
    await send(coordinator, chatId, "add a greeting")
    cloud.hears(cloud.prompts[0] ?? "")
    cloud.says("I am reading the project first.")
    cloud.runs("tool-1", "README.md")

    await waitFor(() => store.getMessages(chatId).some((entry) => entry.kind === "tool_result"))
    expect(coordinator.hasActiveTurn(chatId)).toBe(true)
    expect(spoken(store, chatId)).toContain("I am reading the project first.")
    expect(store.getMessages(chatId).filter((entry) => entry.kind === "tool_call")).toMatchObject([{ tool: { toolId: "tool-1" } }])

    await coordinator.dispose()
    const restarted = await startKanna()
    await restarted.coordinator.placement.resumeCloudTurns()
    cloud.says("The greeting is in place.")
    cloud.handBack("done", "I added greeting.txt.")
    await waitFor(() => !restarted.coordinator.hasActiveTurn(chatId))

    const entries = restarted.store.getMessages(chatId)
    const text = spoken(restarted.store, chatId)
    expect(text.split("I am reading the project first.")).toHaveLength(2)
    expect(text.indexOf("The greeting is in place.")).toBeLessThan(text.indexOf("Finished in Claude cloud"))
    expect(entries.filter((entry) => entry.kind === "tool_call")).toHaveLength(1)
    expect(entries.filter((entry) => entry.kind === "user_prompt")).toHaveLength(1)
  })

  test("when Claude will not show the session, the chat says so once and the run still ends with its answer", async () => {
    const { cloud, store, coordinator, chatId } = await openWorld()
    cloud.transcriptRefusal = "This session requires a trusted device."
    await send(coordinator, chatId, "work unseen")
    await waitFor(() => cloud.transcriptReads > 3)
    cloud.handBack("done", "Done unseen.")
    await waitFor(() => !coordinator.hasActiveTurn(chatId))

    const text = spoken(store, chatId)
    expect(text.split("This session requires a trusted device.")).toHaveLength(2)
    expect(text).toContain("Done unseen.")
    expect(store.getChat(chatId)?.lastTurnOutcome).toBe("success")
  })

  test("a run keeps going while Kanna restarts, and its result still arrives", async () => {
    const { cloud, coordinator, chatId, startKanna } = await openWorld()
    await send(coordinator, chatId, "work through a restart")
    await coordinator.dispose()

    const restarted = await startKanna()
    await restarted.coordinator.placement.resumeCloudTurns()
    expect(restarted.coordinator.runs.runningRuns()).toMatchObject([{ chatId, environmentId: CLOUD_ENVIRONMENT_ID }])
    cloud.handBack("done", "Survived the restart.")
    await waitFor(() => !restarted.coordinator.hasActiveTurn(chatId))

    expect(spoken(restarted.store, chatId)).toContain("Survived the restart.")
    expect(cloud.prompts).toHaveLength(1)
  })

  test("a follow-up goes to the same cloud session, and an earlier hand-back does not end it", async () => {
    const { cloud, store, coordinator, chatId } = await openWorld()
    await store.setSessionTokenForProvider(chatId, "codex", "earlier-codex-session")
    await send(coordinator, chatId, "first")
    cloud.handBack("blocked", "Which colour?")
    await waitFor(() => !coordinator.hasActiveTurn(chatId))
    const branch = store.getChat(chatId)?.cloudRun?.branch

    await send(coordinator, chatId, "blue")
    expect(coordinator.hasActiveTurn(chatId)).toBe(true)
    cloud.handBack("done", "Made it blue.")
    await waitFor(() => !coordinator.hasActiveTurn(chatId))

    expect(store.getChat(chatId)?.cloudRun).toMatchObject({ branch, sessionId: "session_fake" })
    expect(cloud.prompts.at(-1)).toMatch(/^blue/u)
    expect(spoken(store, chatId)).toContain("Made it blue.")
  })

  test("attached files reach the cloud session on a branch of their own, which is gone when the run ends", async () => {
    const { repo, cloud, store, coordinator, chatId } = await openWorld()
    const sketch = attachedFile("sketch one.txt", "a drawing")

    await send(coordinator, chatId, "build what I drew", [sketch])

    const filesBranch = /git fetch origin (kanna\/cloud-files-\S+) /u.exec(cloud.prompts[0] ?? "")?.[1] ?? ""
    expect(cloud.prompts[0]).toContain('path="/tmp/kanna-attachments/sketch_one.txt"')
    expect(cloud.prompts[0]).not.toContain(sketch.absolutePath)
    git(repo.dir, "fetch", "-q", "origin", filesBranch)
    expect(git(repo.dir, "show", "FETCH_HEAD:sketch_one.txt")).toBe("a drawing")
    expect(spoken(store, chatId)).toContain(`pushed to GitHub on branch ${filesBranch}`)

    cloud.handBack("blocked", "Which colour?")
    await waitFor(() => !coordinator.hasActiveTurn(chatId))
    expect(git(repo.dir, "ls-remote", "--heads", "origin")).not.toContain("kanna/cloud-files-")

    await send(coordinator, chatId, "this colour", [attachedFile("colour.txt", "blue")])
    const followUpBranch = /git fetch origin (kanna\/cloud-files-\S+) /u.exec(cloud.prompts[1] ?? "")?.[1] ?? ""
    expect(followUpBranch).not.toBe(filesBranch)
    git(repo.dir, "fetch", "-q", "origin", followUpBranch)
    expect(git(repo.dir, "show", "FETCH_HEAD:colour.txt")).toBe("blue")
    cloud.handBack("done", "Made it blue.")
    await waitFor(() => !coordinator.hasActiveTurn(chatId))
    expect(git(repo.dir, "ls-remote", "--heads", "origin")).not.toContain("kanna/cloud-files-")
  })

  test("an attached file that is gone from this machine stops the run and is named", async () => {
    const { repo, cloud, store, coordinator, chatId } = await openWorld()
    const lost = attachedFile("lost.txt", "x")
    rmSync(lost.absolutePath)

    await send(coordinator, chatId, "read this", [lost])

    expect(spoken(store, chatId)).toContain("the attached file lost.txt could not be read")
    expect(store.getChat(chatId)?.lastTurnOutcome).toBe("failed")
    expect(cloud.prompts).toEqual([])
    expect(git(repo.dir, "ls-remote", "--heads", "origin")).not.toContain("kanna/cloud-files-")
  })

  test("a hand-back pushed to the session's own claude/ branch is found, so the run does not wait for ever", async () => {
    const { cloud, store, coordinator, chatId } = await openWorld()
    await send(coordinator, chatId, "stray")
    cloud.handBack("done", "I used my own branch.", "claude/stray-1")
    await waitFor(() => !coordinator.hasActiveTurn(chatId))

    expect(spoken(store, chatId)).toContain("I used my own branch.")
    expect(store.getChat(chatId)?.cloudRun).toMatchObject({ branch: "claude/stray-1", state: "ended" })
  })

  test("uncommitted changes stop a cloud run and are named, instead of being left out silently", async () => {
    const { repo, cloud, store, coordinator, chatId } = await openWorld()
    writeFileSync(join(repo.dir, "notes.txt"), "one")
    git(repo.dir, "add", "notes.txt")

    await send(coordinator, chatId, "use my notes")

    expect(spoken(store, chatId)).toContain("- notes.txt")
    expect(store.getChat(chatId)?.lastTurnOutcome).toBe("failed")
    expect(cloud.prompts).toEqual([])
    expect(git(repo.dir, "ls-remote", "--heads", "origin")).not.toContain("kanna/cloud-")
  })

  test("when Claude refuses the session the reason reaches the chat and the slot is free", async () => {
    const { cloud, store, coordinator, chatId } = await openWorld()
    cloud.failure = "You have reached your weekly limit."

    await send(coordinator, chatId, "too much")

    expect(spoken(store, chatId)).toContain("You have reached your weekly limit.")
    expect(coordinator.runs.runningRuns()).toEqual([])
    expect(store.getChat(chatId)?.cloudRun).toBeUndefined()
  })

  test("a run whose branch is deleted on GitHub ends and frees its slot", async () => {
    const { repo, store, coordinator, chatId } = await openWorld()
    await send(coordinator, chatId, "lose the branch")
    git(repo.dir, "push", "-q", "origin", "--delete", store.getChat(chatId)?.cloudRun?.branch ?? "")
    await waitFor(() => !coordinator.hasActiveTurn(chatId))

    expect(spoken(store, chatId)).toContain("was deleted on GitHub")
    expect(coordinator.runs.runningRuns()).toEqual([])
  })

  test("continue here puts the chat on the cloud branch with the cloud conversation", async () => {
    const { cloud, store, coordinator, chatId } = await openWorld()
    await send(coordinator, chatId, "start in the cloud")
    cloud.push("cloud.txt", "Add cloud.txt")
    cloud.handBack("done", "Ready.")
    await waitFor(() => !coordinator.hasActiveTurn(chatId))

    await coordinator.placement.continueHere(chatId)

    const folder = resolveChatCwd(store, chatId) ?? ""
    expect(git(folder, "ls-files")).toContain("cloud.txt")
    expect(store.getChat(chatId)).toMatchObject({
      environmentId: LOCAL_ENVIRONMENT_ID,
      sessionTokensByProvider: { claude: "teleported-session" },
    })
  })
})
