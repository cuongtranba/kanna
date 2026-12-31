import { isJsonArray, isJsonObject, parseJsonObject, type JsonObject, type JsonValue } from "#shared/json.ts"
import { CLAUDE_ASK_USER_QUESTION_TOOL_NAME, normalizeToolCall } from "#shared/tools.ts"
import type { AskUserQuestionToolCall, ChatAttachment } from "#shared/types.ts"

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

const TRAILER = { runId: "Kanna-Run-Id", status: "Kanna-Run-Status", summary: "Kanna-Run-Summary", question: "Kanna-Run-Question" } as const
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
  readonly question: JsonObject | null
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

export const QUESTION_ID_PREFIX = "cloud-question-"

export function reportIn(commits: readonly PushedCommit[], runId: string): CloudReport | null {
  const closing = commits.filter((commit) => trailerOf(commit.message, TRAILER.runId) === runId).at(-1)
  if (!closing) return null
  const status = trailerOf(closing.message, TRAILER.status)?.toLowerCase()
  return {
    outcome: CLOUD_OUTCOMES.find((outcome) => outcome === status) ?? "failed",
    reply: bodyOf(closing.message) || trailerOf(closing.message, TRAILER.summary) || subjectOf(closing),
    question: parseJsonObject(trailerOf(closing.message, TRAILER.question) ?? ""),
  }
}

export function questionIn(report: CloudReport, handBackId: string): AskUserQuestionToolCall | null {
  if (report.question === null) return null
  const tool = normalizeToolCall({
    toolName: CLAUDE_ASK_USER_QUESTION_TOOL_NAME,
    toolId: `${QUESTION_ID_PREFIX}${handBackId}`,
    input: report.question,
  })
  return tool.toolKind === "ask_user_question" && tool.input.questions.length > 0 ? tool : null
}

export function answerPrompt(question: AskUserQuestionToolCall, response: JsonValue): string | null {
  const answers = isJsonObject(response) && isJsonObject(response.answers) ? response.answers : {}
  const lines = question.input.questions.flatMap((item) => {
    const answer = answers[item.id ?? item.question] ?? answers[item.question]
    const text = answer !== undefined && isJsonArray(answer) ? answer.map(String).join(", ") : answer
    return typeof text === "string" && text !== "" ? [`${item.question}\nAnswer: ${text}`] : []
  })
  return lines.length === 0 ? null : `The user answered your question:\n\n${lines.join("\n\n")}`
}

const NOBODY_WATCHES =
  "Nobody watches this session, so do not stop to ask; if you cannot continue without the user, hand back with status blocked and say what you need."

const ASKING =
  "The user cannot see a question you ask in this session. When you need a decision from the user, hand back and add the question line described in step 4. Kanna shows it to the user as a question with buttons and sends you the answer in this session."

const QUESTION_STEP = `

4. Only when you need a decision from the user, add one more line after those three. It is JSON on a single line, with the same fields as the AskUserQuestion tool, one to four questions with two to four options each, and the option you recommend first:

${TRAILER.question}: {"questions":[{"question":"Which colour?","header":"Colour","options":[{"label":"Blue","description":"Matches the logo"},{"label":"Red","description":"Stands out"}],"multiSelect":false}]}`

const HAND_BACK_HEADING = "How to hand this work back (from Kanna, the app that started this session)"

export function cloudPrompt(
  { request, runId, branch, attachmentsBranch, canAsk }:
    { request: string; runId: string; branch: string; attachmentsBranch: string | null; canAsk: boolean },
): string {
  return `${request}

---
${HAND_BACK_HEADING}

You run in a cloud session. Kanna's own tools (names starting with mcp__kanna__) and the user's machine are not available here: do the work the request asks for yourself, in this session. ${canAsk ? ASKING : NOBODY_WATCHES}
${attachmentsStep(attachmentsBranch)}
1. The user wants the work on the branch ${branch}, not on the branch this session was put on. Start with: git fetch origin ${branch} && git checkout ${branch}. Commit there and push it to origin as you go. Do not push to another branch, and do not open a pull request unless the request asks for one.
2. When you finish, make one last commit and push it. Use git commit --allow-empty if there is nothing left to commit. Kanna only learns that you are finished from this commit, so never skip it. If the request says not to change, commit or push anything, that is about the project's files: leave them alone and still push this one commit, empty. It exists only on this run's own branch.
3. Write that commit message like this: a short subject line, an empty line, your full reply to the user, an empty line, then exactly these three lines at the end:

${runIdLine(runId)}
${TRAILER.status}: done
${TRAILER.summary}: one line that says what you did

Use the status done, blocked or failed.${canAsk ? QUESTION_STEP : ""}`
}

export const STOP_MESSAGE =
  "The user stopped this run in Kanna. Stop now. Do not commit or push anything more until you get a new message."

export function isSentByKanna(text: string): boolean {
  return text.trim() === STOP_MESSAGE || text.includes(HAND_BACK_HEADING)
}