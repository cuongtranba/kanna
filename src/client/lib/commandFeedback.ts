import { errorMessage, toError } from "#shared/errors.ts"
import type { ClientCommand } from "#shared/protocol.ts"
import type { CommandPort, CommandReply } from "#client/ports/commandPort.ts"
import { sonnerNoticePort, type NoticePort } from "#client/lib/notice.tsx"

const NOT_CONNECTED_MESSAGE = "Not connected to the Kanna server"
export const COMMAND_FAILURE_TITLE = "Action failed"

export function reportCommandFailure(error: Error, notices: NoticePort = sonnerNoticePort): void {
  notices.show({ tone: "error", title: COMMAND_FAILURE_TITLE, description: error.message })
}

type CommandOutcome<T> = { ok: true; value: T } | { ok: false; error: Error }

async function settleWithFeedback<T>(run: () => Promise<T>, notices: NoticePort): Promise<CommandOutcome<T>> {
  try {
    return { ok: true, value: await run() }
  } catch (error) {
    const failure = toError(error)
    reportCommandFailure(failure, notices)
    return { ok: false, error: failure }
  }
}

export async function withCommandFeedback<T>(run: () => Promise<T>, notices: NoticePort = sonnerNoticePort): Promise<T> {
  const outcome = await settleWithFeedback(run, notices)
  if (!outcome.ok) throw outcome.error
  return outcome.value
}

export async function surfaceCommandError<T>(run: () => Promise<T>, notices: NoticePort = sonnerNoticePort): Promise<T | undefined> {
  const outcome = await settleWithFeedback(run, notices)
  return outcome.ok ? outcome.value : undefined
}

export async function sendCommandWithFeedback<C extends ClientCommand>(
  socket: CommandPort | null,
  command: C,
): Promise<CommandReply<C>> {
  return await withCommandFeedback(async () => {
    if (!socket) throw new Error(NOT_CONNECTED_MESSAGE)
    return await socket.command(command)
  })
}

export async function surfaceErrorIn<T>(setError: (message: string | null) => void, run: () => Promise<T>): Promise<void> {
  setError(null)
  try {
    await run()
  } catch (error) {
    setError(errorMessage(error))
  }
}
