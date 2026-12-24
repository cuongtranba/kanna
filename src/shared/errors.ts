
export function toError(e: unknown): Error {
  if (e instanceof Error) return e
  if (typeof e === "string") return new Error(e)
  try {
    return new Error(JSON.stringify(e))
  } catch {
    return new Error(String(e))
  }
}

export function errorMessage(e: unknown): string {
  return toError(e).message
}

export function isErrnoException(e: unknown): e is NodeJS.ErrnoException {
  return e instanceof Error && "code" in e
}

export function isRecord<T>(value: T): value is T & Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function asRecord<T>(value: T) {
  return isRecord(value) ? value : null
}

export function failureResult(reason: unknown): { ok: false; error: string } {
  return { ok: false, error: errorMessage(reason) }
}

export function onRejected(handle: (error: Error) => void): (reason: unknown) => void {
  return (reason) => {
    handle(toError(reason))
  }
}


export class StaleStateError extends Error {}

export class CommandOutcomeUnknownError extends Error {}

export function isCommandOutcomeUnknown(error: Error): boolean {
  return error instanceof CommandOutcomeUnknownError
}

export function chatNotFound(): StaleStateError {
  return new StaleStateError("Chat not found")
}

export function projectNotFound(): StaleStateError {
  return new StaleStateError("Project not found")
}

export function queuedMessageNotFound(): StaleStateError {
  return new StaleStateError("Queued message not found")
}

const PROJECT_FOLDER_UNAVAILABLE = "is missing or is not a folder. Restore the folder and try again."

export function projectFolderUnavailable(title: string, localPath: string): StaleStateError {
  return new StaleStateError(`No session can start in ${title}: ${localPath} ${PROJECT_FOLDER_UNAVAILABLE}`)
}

export function isProjectFolderUnavailable(error: Error): boolean {
  return error.message.endsWith(PROJECT_FOLDER_UNAVAILABLE)
}

export const DECISION_NO_LONGER_PENDING = "This request is no longer waiting for an answer"

export function decisionNoLongerPending(): StaleStateError {
  return new StaleStateError(DECISION_NO_LONGER_PENDING)
}

export function isDecisionNoLongerPending(error: Error): boolean {
  return error.message === DECISION_NO_LONGER_PENDING
}

export function fileNoLongerChanged(path: string): StaleStateError {
  return new StaleStateError(`File is no longer changed: ${path}`)
}
