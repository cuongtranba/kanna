import type { ChatAttachment } from "#shared/types.ts"

const ATTACHMENTS_FOLDER = "/tmp/kanna-attachments"
const UNSAFE_IN_FILE_NAME = /[^A-Za-z0-9._-]/gu

export interface SentAttachment {
  readonly name: string
  readonly localPath: string
  readonly inCloud: ChatAttachment
}

export function attachmentsForCloud(attachments: readonly ChatAttachment[]): SentAttachment[] {
  const taken = new Set<string>()
  return attachments.map((attachment, index) => {
    const plain = (attachment.absolutePath.split(/[\\/]/u).at(-1) ?? "").replace(UNSAFE_IN_FILE_NAME, "_") || "file"
    const name = taken.has(plain) || plain.startsWith(".") ? `${index + 1}-${plain}` : plain
    taken.add(name)
    const path = `${ATTACHMENTS_FOLDER}/${name}`
    return { name, localPath: attachment.absolutePath, inCloud: { ...attachment, absolutePath: path, relativePath: path } }
  })
}

function attachmentsStep(branch: string | null): string {
  if (branch === null) return ""
  return `
The files attached to the request are not in the repository. Before anything else, put them in ${ATTACHMENTS_FOLDER} with this command, then read them there and never commit them:

git fetch origin ${branch} && mkdir -p ${ATTACHMENTS_FOLDER} && git archive FETCH_HEAD | tar -x -C ${ATTACHMENTS_FOLDER}
`
}

export const CLOUD_OUTCOMES = ["done", "blocked", "failed"] as const
export type CloudOutcome = (typeof CLOUD_OUTCOMES)[number]

const TRAILER = { runId: "Kanna-Run-Id", status: "Kanna-Run-Status", summary: "Kanna-Run-Summary" } as const
const TRAILER_LINE = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)+: /u

export function runIdLine(runId: string): string {
  return `${TRAILER.runId}: ${runId}`
}

export interface PushedCommit {
  readonly sha: string
  readonly message: string
}

export interface CloudReport {
  readonly outcome: CloudOutcome
  readonly reply: string
}

export function subjectOf(commit: PushedCommit): string {
  return commit.message.split("\n", 1)[0] ?? ""
}

function trailerOf(message: string, name: string): string | null {
  const lines = message.split("\n").filter((line) => line.startsWith(`${name}:`))
  return lines.at(-1)?.slice(name.length + 1).trim() ?? null
}

function bodyOf(message: string): string {
  const lines = message.split("\n").slice(1)
  const lastSpoken = lines.filter((line) => line.trim() !== "" && !TRAILER_LINE.test(line)).at(-1)
  return lastSpoken === undefined ? "" : lines.slice(0, lines.lastIndexOf(lastSpoken) + 1).join("\n").trim()
}

export function reportIn(commits: readonly PushedCommit[], runId: string): CloudReport | null {
  const closing = commits.filter((commit) => trailerOf(commit.message, TRAILER.runId) === runId).at(-1)
  if (!closing) return null
  const status = trailerOf(closing.message, TRAILER.status)?.toLowerCase()
  return {
    outcome: CLOUD_OUTCOMES.find((outcome) => outcome === status) ?? "failed",
    reply: bodyOf(closing.message) || trailerOf(closing.message, TRAILER.summary) || subjectOf(closing),
  }
}

export function cloudPrompt(
  { request, runId, branch, attachmentsBranch }: { request: string; runId: string; branch: string; attachmentsBranch: string | null },
): string {
  return `${request}

---
How to hand this work back (from Kanna, the app that started this session)

You run in a cloud session. Kanna's own tools (names starting with mcp__kanna__) and the user's machine are not available here: do the work the request asks for yourself, in this session. Nobody watches this session, so do not stop to ask; if you cannot continue without the user, hand back with status blocked and say what you need.
${attachmentsStep(attachmentsBranch)}
1. The user wants the work on the branch ${branch}, not on the branch this session was put on. Start with: git fetch origin ${branch} && git checkout ${branch}. Commit there and push it to origin as you go. Do not push to another branch, and do not open a pull request unless the request asks for one.
2. When you finish, make one last commit and push it. Use git commit --allow-empty if there is nothing left to commit. Kanna only learns that you are finished from this commit, so never skip it. If the request says not to change, commit or push anything, that is about the project's files: leave them alone and still push this one commit, empty. It exists only on this run's own branch.
3. Write that commit message like this: a short subject line, an empty line, your full reply to the user, an empty line, then exactly these three lines at the end:

${runIdLine(runId)}
${TRAILER.status}: done
${TRAILER.summary}: one line that says what you did

Use the status done, blocked or failed.`
}

export const STOP_MESSAGE =
  "The user stopped this run in Kanna. Stop now. Do not commit or push anything more until you get a new message."