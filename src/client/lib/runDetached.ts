import { LOG_PREFIX } from "#shared/branding.ts"
import { onRejected } from "#shared/errors.ts"
import { log } from "#shared/log.ts"

export function runDetached<T>(label: string, task: Promise<T>): void {
  task.then(undefined, onRejected((error) => log.error(LOG_PREFIX, `${label} failed`, error)))
}
