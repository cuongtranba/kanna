import { randomUUID } from "node:crypto"
import { AGENT_PROVIDERS } from "#shared/core-types.ts"
import { errorMessage, toError } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import type { AskUserQuestionToolCall, ChatAttachment } from "#shared/types.ts"
import type { CloudRun } from "#shared/run-environments/cloud-run.ts"
import type { RunOrigin } from "#shared/run-environments/run-origin.ts"
import { LOCAL_ENVIRONMENT_ID } from "#shared/run-environments/settings.ts"
import { timestamped } from "#shared/transcript-entry.ts"
import {
  deleteRemoteBranch,
  describeChanges,
  fetchCommits,
  openBranchHere,
  openLaunchCheckout,
  pushAttachments,
  findSessionBranch,
  readRemoteHeads,
  untrackedNotice,
} from "#server/cloud-runs/cloud-branch.ts"
import { mapClaudeRecordsToEntries, sourceUuidsOfEntries } from "#server/claude-session-mapper.ts"
import type { ClaudeSessionRecord } from "#server/claude-session-types.ts"
import type { CloudCli } from "#server/cloud-runs/cloud-cli.ts"
import { NOBODY_ANSWERS, permissionCardOf, permissionVerdictOf, questionOf, type CloudPrompt, type CloudVerdict } from "#server/cloud-runs/cloud-prompts.ts"
import { toolRequestVerdict } from "#server/claude-spawn-helpers.ts"
import { toJsonObject } from "#server/json-boundary.ts"
import { isJsonObject, type JsonValue } from "#shared/json.ts"
import { answerPrompt, attachmentsForCloud, cloudPrompt, isSentByKanna, questionIn, QUESTION_ID_PREFIX, reportIn, runIdLine, STOP_MESSAGE, subjectOf, type CloudReport, type PushedCommit } from "#server/cloud-runs/cloud-report.ts"
import { CloudRunRefused } from "#server/cloud-runs/cloud-run-refused.ts"
import { resolveChatCwd } from "#server/claude-session-config.ts"
import type { EventStore } from "#server/event-store.ts"
import type { ChatRecord } from "#server/events.ts"
import type { HarnessEvent, HarnessTurn } from "#server/harness-types.ts"
import type { AskUser } from "#server/pending-tool-slot.ts"
import { defaultSchedule } from "#server/service-bus/scheduler.ts"

const FAST_WATCH_MS = 10 * 60_000
const TRANSCRIPT_WATCH_MS = 5_000
const LAST_WORDS_READS = 12
const QUIET_NOTICE_MS = 30 * 60_000
const LOST_AFTER_MS = 24 * 60 * 60_000
const WRITTEN_BY_THE_SESSION = /^\s*<[a-z][a-z-]*>/u
const ANSWERED_IN_CLAUDE = "Answered in Claude."

export interface CloudTurnRequest {
  readonly chatId: string
  readonly text: string
  readonly attachments: readonly ChatAttachment[]
  readonly withHistory: (text: string) => string
  readonly model: string
  readonly runOrigin: RunOrigin
  readonly ask: AskUser
}

type CloudMessage = Pick<CloudTurnRequest, "chatId" | "text" | "attachments" | "model" | "runOrigin">

export interface CloudRunsPorts {
  readonly store: Pick<
    EventStore,
    | "getChat" | "getProject" | "getEntriesSince" | "requireChat" | "appendMessage" | "setCloudRun" | "setSessionTokenForProvider"
    | "attachChatProjects" | "setChatEnvironment"
  >
  readonly cli: CloudCli
  readonly allowsWithoutAsking: () => boolean
  readonly now: () => number
  readonly wait: (delayMs: number, signal: AbortSignal) => Promise<void>
}

function watchDelay(watchedMs: number): number {
  return watchedMs < FAST_WATCH_MS ? 15_000 : 60_000
}

const FOLLOW_MS = watchDelay(0)

function status(text: string, tone?: "info"): HarnessEvent {
  return { type: "transcript", entry: timestamped({ kind: "status", status: text, persistent: true, tone }) }
}

function result(text: string, isError: boolean, durationMs: number): HarnessEvent {
  return {
    type: "transcript",
    entry: timestamped({ kind: "result", subtype: isError ? "error" : "success", isError, durationMs, result: isError ? text : "" }),
  }
}

function isShown(record: ClaudeSessionRecord): boolean {
  if (record.type !== "user" || typeof record.content !== "string") return true
  return !isSentByKanna(record.content) && !WRITTEN_BY_THE_SESSION.test(record.content)
}

function isTypedInClaude(event: HarnessEvent): boolean {
  return event.type === "transcript" && event.entry.kind === "user_prompt"
}

function canAsk(runOrigin: RunOrigin): boolean {
  return runOrigin !== "cron"
}

function startOf(records: readonly ClaudeSessionRecord[], startedAt: number): number {
  return records.reduce((earliest, { timestamp }) => {
    const at = Date.parse(timestamp ?? "")
    return at < earliest ? at : earliest
  }, startedAt)
}

function pushedNotice(commits: readonly PushedCommit[]): string {
  return `Pushed ${commits.map((commit) => `${commit.sha.slice(0, 8)} ${subjectOf(commit)}`).join(", ")}`
}

const OUTCOME_HEADING: Readonly<Record<CloudReport["outcome"], string>> = {
  done: "Finished in Claude cloud",
  blocked: "Claude cloud needs you to continue",
  failed: "The run in Claude cloud failed",
}

type SessionTranscript = ReturnType<CloudRuns["transcriptOf"]>
type SessionPrompts = ReturnType<CloudRuns["promptsOf"]>

export class CloudRuns {
  private readonly followed = new Map<string, { readonly transcript: SessionTranscript; looks: number }>()

  constructor(private readonly ports: CloudRunsPorts) {}

  untilNextLook(signal: AbortSignal): Promise<void> {
    return this.ports.wait(FOLLOW_MS, signal)
  }

  async turnStartedInClaude(chatId: string): Promise<CloudRun | null> {
    const { store, now } = this.ports
    const ended = store.getChat(chatId)?.cloudRun
    if (!ended || ended.state !== "ended" || ended.sessionId === null) return null
    const idleMs = now() - ended.lastPushAt
    if (idleMs >= LOST_AFTER_MS) return null
    const follower = this.followed.get(chatId) ?? { transcript: this.transcriptOf(chatId, ended), looks: 0 }
    this.followed.set(chatId, follower)
    follower.looks += 1
    if (!follower.transcript.isReadable() || follower.looks % (watchDelay(idleMs) / FOLLOW_MS) !== 0) return null
    const said = await follower.transcript.news()
    const current = store.getChat(chatId)?.cloudRun
    if (said.length === 0 || !follower.transcript.isReadable()) return null
    if (current?.state !== "ended" || current.startedAt !== ended.startedAt) return null
    const started: CloudRun = {
      ...ended, state: "working", startedIn: "claude", runOrigin: "user", baseSha: ended.seenSha, startedAt: now(), lastPushAt: now(), awaitsAnswer: false,
    }
    await store.setCloudRun(chatId, started)
    return started
  }

  async startTurn(request: CloudTurnRequest): Promise<HarnessTurn> {
    const chat = this.ports.store.requireChat(request.chatId)
    const resumable = this.sessionToContinue(chat)
    try {
      const run = resumable ? await this.continueSession(resumable, request) : await this.launch(chat, request)
      return this.watch(request.chatId, run, request.ask)
    } catch (error) {
      throw error instanceof CloudRunRefused ? error : new CloudRunRefused(errorMessage(toError(error)))
    }
  }

  resumeTurn(chatId: string, run: CloudRun, ask: AskUser): HarnessTurn {
    return this.watch(chatId, run, ask)
  }

  async continueHere(chatId: string): Promise<void> {
    const { store, cli } = this.ports
    const chat = store.requireChat(chatId)
    const run = chat.cloudRun
    if (!run?.sessionId) throw new Error("This chat has no cloud session to continue.")
    if (run.state === "working") throw new Error("Stop the cloud run before you continue here.")
    const here = await openBranchHere(this.folderOf(chatId), run.branch)
    const sessionToken = await cli.bringHere({ sessionId: run.sessionId, cwd: here.folder })
    await store.attachChatProjects(chatId, [
      { projectId: chat.projectId, worktreePath: here.folder, role: "primary" },
      ...(chat.stackBindings ?? []).filter((binding) => binding.role !== "primary"),
    ])
    await store.setSessionTokenForProvider(chatId, "claude", sessionToken)
    await store.setChatEnvironment(chatId, LOCAL_ENVIRONMENT_ID)
    await store.setCloudRun(chatId, null)
    await store.appendMessage(chatId, timestamped({
      kind: "status",
      status: `This chat continues on this machine, on branch ${run.branch}, at ${here.folder}.`,
      persistent: true,
      tone: "info",
    }))
  }

  private sessionToContinue(chat: ChatRecord): (CloudRun & { sessionId: string }) | null {
    const run = chat.cloudRun
    const workedHereSince = Object.values(chat.sessionTokensByProvider).some((token) => token != null)
    if (!run || run.sessionId === null || workedHereSince) return null
    return { ...run, sessionId: run.sessionId }
  }

  private folderOf(chatId: string): string {
    const folder = resolveChatCwd(this.ports.store, chatId)
    if (folder === undefined) throw new Error("The project of this chat no longer exists.")
    return folder
  }

  private async launch(chat: ChatRecord, request: CloudTurnRequest): Promise<CloudRun> {
    const { store, cli } = this.ports
    const runId = randomUUID()
    const branch = `kanna/cloud-${chat.id.slice(0, 8)}-${runId.slice(0, 4)}`
    const checkout = await openLaunchCheckout(this.folderOf(chat.id), branch)
    try {
      const launching: CloudRun = {
        ...this.freshRun(request, runId, checkout.headSha),
        state: "launching",
        sessionId: null,
        sessionUrl: null,
        branch,
      }
      await store.setCloudRun(chat.id, launching)
      if (checkout.untracked.length > 0) await this.note(chat.id, untrackedNotice(checkout.untracked))
      const attachmentsBranch = await this.sendAttachments(chat.id, checkout.folder, runId, request.attachments)
      const session = await cli.createSession({
        cwd: checkout.folder,
        prompt: cloudPrompt({ request: request.withHistory(request.text), runId, branch, attachmentsBranch, canAsk: canAsk(request.runOrigin) }),
        name: chat.title,
        model: request.model,
      })
      const run: CloudRun = {
        ...launching,
        state: "working",
        sessionId: session.sessionId,
        sessionUrl: session.url,
        attachmentsBranch: attachmentsBranch ?? undefined,
      }
      await store.setCloudRun(chat.id, run)
      for (const provider of AGENT_PROVIDERS) await store.setSessionTokenForProvider(chat.id, provider, null)
      await this.note(chat.id, `Running in Claude cloud on branch ${branch}. No agent runs on this machine meanwhile.`, "info")
      return run
    } catch (error) {
      await store.setCloudRun(chat.id, null)
      await this.dropAttachments(chat.id, attachmentsBranchOf(runId, request.attachments))
      throw error
    } finally {
      await checkout.dispose().catch((error: Error) => {
        log.warn("[kanna/cloud] removing the launch checkout failed", { chatId: chat.id, error: errorMessage(error) })
      })
    }
  }

  private async continueSession(previous: CloudRun & { sessionId: string }, request: CloudMessage): Promise<CloudRun> {
    const folder = this.folderOf(request.chatId)
    const heads = await readRemoteHeads(folder, previous.branch)
    if (!heads) throw new CloudRunRefused("GitHub cannot be reached from this machine, so nothing was sent to Claude cloud.")
    if (heads.branchHead === null) {
      throw new CloudRunRefused(`The branch ${previous.branch} is no longer on GitHub, so this cloud session cannot hand back its work. Use /clear to start a new one.`)
    }
    const runId = randomUUID()
    const { store, cli } = this.ports
    const sending = attachmentsBranchOf(runId, request.attachments)
    const run: CloudRun = { ...previous, ...this.freshRun(request, runId, heads.branchHead), state: "working", attachmentsBranch: sending ?? undefined }
    await store.setCloudRun(request.chatId, { ...run, state: "launching" })
    try {
      const attachmentsBranch = await this.sendAttachments(request.chatId, folder, runId, request.attachments)
      await cli.sendMessage({
        sessionId: previous.sessionId,
        text: cloudPrompt({ request: request.text, runId, branch: previous.branch, attachmentsBranch, canAsk: canAsk(request.runOrigin) }),
        cwd: folder,
      })
    } catch (error) {
      await store.setCloudRun(request.chatId, previous)
      await this.dropAttachments(request.chatId, sending)
      throw error
    }
    await store.setCloudRun(request.chatId, run)
    return run
  }

  private freshRun(request: CloudMessage, runId: string, sha: string) {
    const now = this.ports.now()
    return { runId, baseSha: sha, seenSha: sha, startedAt: now, lastPushAt: now, model: request.model, runOrigin: request.runOrigin, awaitsAnswer: false, startedIn: undefined }
  }

  private async sendAttachments(chatId: string, folder: string, runId: string, attachments: readonly ChatAttachment[]): Promise<string | null> {
    const branch = attachmentsBranchOf(runId, attachments)
    if (branch === null) return null
    await pushAttachments(folder, branch, attachmentsForCloud(attachments))
    await this.note(chatId, `The attached files were pushed to GitHub on branch ${branch}, where everyone who can read the repository can read them. Kanna deletes that branch when this run ends.`)
    return branch
  }

  private async dropAttachments(chatId: string, branch: string | null | undefined): Promise<void> {
    if (branch == null) return
    const folder = resolveChatCwd(this.ports.store, chatId)
    if (folder === undefined) return
    await deleteRemoteBranch(folder, branch).catch((error: Error) => {
      log.warn("[kanna/cloud] deleting the attachments branch failed", { chatId, branch, error: errorMessage(error) })
    })
  }

  private async note(chatId: string, text: string, tone?: "info"): Promise<void> {
    await this.ports.store.appendMessage(chatId, timestamped({ kind: "status", status: text, persistent: true, tone }))
  }

  private watch(chatId: string, run: CloudRun, ask: AskUser): HarnessTurn {
    const stop = new AbortController()
    this.followed.delete(chatId)
    return {
      provider: "claude",
      stream: this.eventsOf(chatId, run, ask, stop.signal),
      interrupt: async () => {
        stop.abort()
        await this.askToStop(chatId)
      },
      close: () => { stop.abort() },
    }
  }

  private async askToStop(chatId: string): Promise<void> {
    const { store, cli } = this.ports
    const run = store.getChat(chatId)?.cloudRun
    if (!run || run.state === "ended") return
    await store.setCloudRun(chatId, { ...run, state: "ended", awaitsAnswer: false })
    await this.dropAttachments(chatId, run.attachmentsBranch)
    if (run.sessionId === null || run.awaitsAnswer) return
    await this.note(chatId, "Kanna stopped waiting for this run and asked the cloud session to stop. Open it in Claude to make sure it did.")
    await cli.sendMessage({ sessionId: run.sessionId, text: STOP_MESSAGE, cwd: this.folderOf(chatId) }).catch(async (error: Error) => {
      await this.note(chatId, `The cloud session could not be asked to stop and may still be working. ${errorMessage(error)}`)
    })
  }

  private transcriptOf(chatId: string, { sessionId, startedAt }: CloudRun) {
    const { store, cli } = this.ports
    let shown: Set<string> | null = null
    let turnOver = false
    let resumeAt: string | null = null
    let readable = sessionId !== null
    let refusalNoted = false
    return {
      watchDelay: (branchDelay: number) => (readable ? Math.min(TRANSCRIPT_WATCH_MS, branchDelay) : branchDelay),
      isReadable: () => readable,
      isOver: () => !readable || turnOver,
      news: async (): Promise<HarnessEvent[]> => {
        if (sessionId === null) return []
        const transcript = await cli.readTranscript({ sessionId, resumeAt }).catch((error: Error) => {
          log.warn("[kanna/cloud] reading the session's messages failed, trying again", { chatId, error: errorMessage(error) })
          return null
        })
        if (transcript === null) return []
        readable = transcript.kind === "records"
        if (transcript.kind === "unavailable") {
          if (refusalNoted) return []
          refusalNoted = true
          return [status(`${transcript.reason} Kanna shows the pushes and the answer of this run, but not its messages as they happen.`)]
        }
        resumeAt = transcript.resumeAt
        if (transcript.records.length === 0) return []
        const last = transcript.records.filter((record) => record.type === "user" || record.type === "assistant").at(-1)
        if (last) turnOver = last.type === "assistant" && last.stopReason === "end_turn"
        const known = shown ?? sourceUuidsOfEntries(store.getEntriesSince(chatId, startOf(transcript.records, startedAt)))
        shown = known
        const unseen = transcript.records.filter((record) => record.uuid !== undefined && !known.has(record.uuid))
        for (const record of unseen) if (record.uuid !== undefined) known.add(record.uuid)
        return mapClaudeRecordsToEntries(unseen.filter(isShown)).map((entry) => ({
          type: "transcript",
          entry: entry.kind === "user_prompt" ? { ...entry, messageId: entry._id, origin: { kind: "claude_cloud" } } : { ...entry, messageId: entry._id },
        }))
      },
    }
  }

  private promptsOf(chatId: string, { sessionId }: CloudRun) {
    const { cli } = this.ports
    const open = new Map<string, CloudPrompt>()
    let resumeAt: string | null = null
    let readable = sessionId !== null
    return {
      open: async (): Promise<CloudPrompt[]> => {
        if (!readable || sessionId === null) return []
        try {
          const news = await cli.readPrompts({ sessionId, resumeAt })
          readable = news !== null
          resumeAt = news?.resumeAt ?? resumeAt
          for (const prompt of news?.asked ?? []) open.set(prompt.requestId, prompt)
          for (const requestId of news?.settled ?? []) open.delete(requestId)
        } catch (error) {
          log.warn("[kanna/cloud] reading the session's prompts failed, trying again", { chatId, error: errorMessage(toError(error)) })
        }
        return [...open.values()]
      },
      answer: async (prompt: CloudPrompt, verdict: CloudVerdict): Promise<HarnessEvent[]> => {
        open.delete(prompt.requestId)
        if (sessionId === null) return []
        try {
          await cli.answerPrompt({ sessionId, prompt, verdict })
          return []
        } catch (error) {
          return [status(`Kanna could not answer the cloud session: ${prompt.title}. Open it in Claude to answer there. ${errorMessage(toError(error))}`)]
        }
      },
    }
  }

  private showsToolCall(chatId: string, run: CloudRun, toolId: string): boolean {
    return this.ports.store.getEntriesSince(chatId, run.startedAt).some((entry) => entry.kind === "tool_call" && entry.tool.toolId === toolId)
  }

  private async *askWhileWatching(
    ask: AskUser, tool: Parameters<AskUser>[0]["tool"], signal: AbortSignal,
    look: () => Promise<{ readonly said: readonly HarnessEvent[]; readonly answeredInClaude: boolean }>,
  ): AsyncGenerator<HarnessEvent, JsonValue | null> {
    const answeredElsewhere = new AbortController()
    const asking = ask({ tool }, answeredElsewhere.signal).then((response) => ({ response }))
    for (;;) {
      const answered = await Promise.race([asking, this.ports.wait(TRANSCRIPT_WATCH_MS, signal).then(() => null)])
      if (answered) return isJsonObject(answered.response) && answered.response.discarded === true ? null : answered.response
      if (signal.aborted) return null
      const { said, answeredInClaude } = await look()
      yield* said
      if (answeredInClaude) answeredElsewhere.abort()
    }
  }

  private async *answerPrompts(
    chatId: string, run: CloudRun, prompts: SessionPrompts, transcript: SessionTranscript, ask: AskUser, signal: AbortSignal,
  ): AsyncGenerator<HarnessEvent> {
    for (const prompt of await prompts.open()) {
      if (signal.aborted) return
      const question = questionOf(prompt)
      if (!question && this.ports.allowsWithoutAsking()) {
        yield status(`Kanna allowed this for the cloud session: ${prompt.title}`, "info")
        yield* await prompts.answer(prompt, { behavior: "allow", updatedInput: prompt.input })
        continue
      }
      if (!canAsk(run.runOrigin)) {
        yield* await prompts.answer(prompt, { behavior: "deny", message: NOBODY_ANSWERS })
        continue
      }
      const tool = question ?? permissionCardOf(prompt)
      if (!this.showsToolCall(chatId, run, tool.toolId)) {
        if (question && transcript.isReadable()) continue
        yield { type: "transcript", entry: timestamped({ kind: "tool_call", tool }) }
      }
      const response = yield* this.askWhileWatching(ask, tool, signal, async () => ({
        said: [],
        answeredInClaude: !(await prompts.open()).some((open) => open.requestId === prompt.requestId),
      }))
      if (signal.aborted) return
      if (response === null) {
        if (!question) yield { type: "transcript", entry: timestamped({ kind: "tool_result", toolId: tool.toolId, content: ANSWERED_IN_CLAUDE }) }
        continue
      }
      if (!question) {
        yield* await prompts.answer(prompt, permissionVerdictOf(prompt, response))
        continue
      }
      const verdict = toolRequestVerdict(question, response)
      yield* await prompts.answer(
        prompt,
        verdict.behavior === "allow" ? { behavior: "allow", updatedInput: toJsonObject(verdict.updatedInput ?? {}) } : { behavior: "deny", message: verdict.message },
      )
    }
  }

  private async *lastWords(transcript: SessionTranscript, signal: AbortSignal): AsyncGenerator<HarnessEvent> {
    for (let read = 1; ; read += 1) {
      yield* await transcript.news()
      if (transcript.isOver() || read === LAST_WORDS_READS) return
      await this.ports.wait(TRANSCRIPT_WATCH_MS, signal)
      if (signal.aborted) return
    }
  }

  private questionCard(chatId: string, run: CloudRun, report: CloudReport, head: string): AskUserQuestionToolCall | null {
    const asked = canAsk(run.runOrigin) ? questionIn(report, `${run.runId}-${head.slice(0, 8)}`) : null
    if (!asked || !run.awaitsAnswer) return asked
    const shown = this.ports.store.getEntriesSince(chatId, run.startedAt)
      .flatMap((entry) => (entry.kind === "tool_call" && entry.tool.toolId.startsWith(QUESTION_ID_PREFIX) ? [entry.tool.toolId] : []))
      .at(-1)
    return shown === undefined ? asked : { ...asked, toolId: shown }
  }

  private async *handBack(
    chatId: string, run: CloudRun, report: CloudReport, head: string, transcript: SessionTranscript, ask: AskUser, signal: AbortSignal,
  ): AsyncGenerator<HarnessEvent, CloudRun | null> {
    const { store, now } = this.ports
    const question = this.questionCard(chatId, run, report, head)
    if (!run.awaitsAnswer) {
      const text = await this.reportText(report, this.folderOf(chatId), run, head)
      yield { type: "transcript", entry: timestamped({ kind: "assistant_text", text }) }
      if (question) yield { type: "transcript", entry: timestamped({ kind: "tool_call", tool: question }) }
      await this.dropAttachments(chatId, run.attachmentsBranch)
    }
    const read: CloudRun = { ...run, seenSha: head, lastPushAt: now(), attachmentsBranch: undefined, awaitsAnswer: false }
    let answer: string | null = null
    if (question) {
      let answeredInClaude = run.awaitsAnswer === true && run.startedIn === "claude"
      if (!answeredInClaude) {
        await store.setCloudRun(chatId, { ...run, attachmentsBranch: undefined, awaitsAnswer: true, startedIn: undefined })
        const response = yield* this.askWhileWatching(ask, question, signal, async () => {
          const said = await transcript.news()
          answeredInClaude ||= said.some(isTypedInClaude)
          return { said, answeredInClaude }
        })
        if (signal.aborted) return null
        if (response !== null) answer = answerPrompt(question, response)
      }
      if (answeredInClaude && answer === null) {
        yield { type: "transcript", entry: timestamped({ kind: "tool_result", toolId: question.toolId, content: ANSWERED_IN_CLAUDE }) }
        const watching: CloudRun = { ...read, startedIn: "claude" }
        await store.setCloudRun(chatId, watching)
        return watching
      }
    }
    const ended: CloudRun = { ...read, state: "ended" }
    await store.setCloudRun(chatId, ended)
    if (answer !== null && ended.sessionId !== null) {
      const { sessionId, model, runOrigin } = ended
      return this.continueSession({ ...ended, sessionId }, { chatId, text: answer, attachments: [], model, runOrigin })
    }
    yield result(report.reply, report.outcome === "failed", now() - run.startedAt)
    return null
  }

  private async *eventsOf(chatId: string, started: CloudRun, ask: AskUser, signal: AbortSignal): AsyncGenerator<HarnessEvent> {
    const { store, now, wait } = this.ports
    const repo = this.folderOf(chatId)
    let run = started
    let quietNoted = false
    let seenSessionHeads = ""
    let sinceBranchReadMs = 0
    const transcript = this.transcriptOf(chatId, started)
    const prompts = this.promptsOf(chatId, started)
    const save = async (change: Partial<CloudRun>) => {
      run = { ...run, ...change }
      await store.setCloudRun(chatId, run)
      if (change.state === "ended") await this.dropAttachments(chatId, run.attachmentsBranch)
    }
    const fail = async (text: string) => {
      await save({ state: "ended" })
      return result(text, true, now() - run.startedAt)
    }

    for (;;) {
      const branchDelay = watchDelay(now() - run.lastPushAt)
      const delay = transcript.watchDelay(Math.max(branchDelay - sinceBranchReadMs, 0))
      await wait(delay, signal)
      if (signal.aborted) return
      const said = await transcript.news()
      yield* said
      if (signal.aborted) return
      if (run.startedIn !== "claude" && said.some(isTypedInClaude)) await save({ startedIn: "claude" })
      yield* this.answerPrompts(chatId, run, prompts, transcript, ask, signal)
      if (signal.aborted) return
      const rested = run.startedIn === "claude" && transcript.isOver() && (await prompts.open()).length === 0
      sinceBranchReadMs += delay
      if (sinceBranchReadMs < branchDelay && !rested) continue
      sinceBranchReadMs = 0
      const heads = await readRemoteHeads(repo, run.branch)
      if (signal.aborted) return
      if (heads && heads.sessionHeads !== seenSessionHeads) {
        const strayed = await findSessionBranch(repo, runIdLine(run.runId)).catch(() => undefined)
        if (signal.aborted) return
        if (strayed !== undefined) seenSessionHeads = heads.sessionHeads
        if (strayed && strayed.branch !== run.branch) {
          await save({ branch: strayed.branch, seenSha: run.baseSha })
          continue
        }
      }
      if (heads?.branchHead === null) {
        yield await fail(`The branch ${run.branch} was deleted on GitHub, so the result of this run cannot be read.`)
        return
      }
      if (heads && heads.branchHead !== run.seenSha) {
        const commits = await fetchCommits(repo, run.branch, run.seenSha).catch((error: Error) => {
          log.warn("[kanna/cloud] fetching the branch failed, trying again", { chatId, error: errorMessage(error) })
          return null
        })
        if (signal.aborted) return
        if (commits === null) continue
        quietNoted = false
        if (commits.length > 0 && !run.awaitsAnswer) yield status(pushedNotice(commits), "info")
        const report = reportIn(commits, run.runId)
        if (report) {
          yield* this.lastWords(transcript, signal)
          if (signal.aborted) return
          const next = yield* this.handBack(chatId, run, report, heads.branchHead, transcript, ask, signal)
          if (next === null) return
          run = next
          continue
        }
        await save({ seenSha: heads.branchHead, lastPushAt: now() })
      }
      if (rested) {
        yield* this.lastWords(transcript, signal)
        if (signal.aborted) return
        if (!transcript.isOver()) continue
        await save({ state: "ended", lastPushAt: now() })
        yield result("", false, now() - run.startedAt)
        return
      }
      const quietMs = now() - run.lastPushAt
      if (quietMs >= LOST_AFTER_MS) {
        yield await fail("The cloud session pushed nothing for a day, so Kanna stopped waiting. Open it in Claude to see what happened.")
        return
      }
      if (quietMs >= QUIET_NOTICE_MS && !quietNoted) {
        quietNoted = true
        yield status("The cloud session has pushed nothing for 30 minutes. It may still be working. Open it in Claude to check.")
      }
    }
  }

  private async reportText(report: CloudReport, repo: string, run: CloudRun, head: string): Promise<string> {
    const changes = await describeChanges(repo, run.branch, run.baseSha, head)
      .catch((error: Error) => `The changes could not be read. ${errorMessage(error)}`)
    return `**${OUTCOME_HEADING[report.outcome]}**\n\n${report.reply}\n\nChanges on \`${run.branch}\`:\n\n${changes}`
  }
}

function attachmentsBranchOf(runId: string, attachments: readonly ChatAttachment[]): string | null {
  return attachments.length === 0 ? null : `kanna/cloud-files-${runId.slice(0, 8)}`
}

function waitOrAbort(delayMs: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve()
    const cancel = defaultSchedule(resolve, delayMs)
    signal.addEventListener("abort", () => { cancel(); resolve() }, { once: true })
  })
}

export function createCloudRuns(store: CloudRunsPorts["store"], cli: CloudCli, allowsWithoutAsking: () => boolean): CloudRuns {
  return new CloudRuns({ store, cli, allowsWithoutAsking, now: Date.now, wait: waitOrAbort })
}
