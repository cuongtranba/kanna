import type { RunVariables } from "#shared/run-environments/settings.ts"

interface ReusableStdioSession {
  readonly closed: boolean
  readonly cwd: string
  readonly variablesKey: string
  readonly pendingTurn: object | null
  readonly mcpUsableUntil: number | null
}

export function variablesKeyOf(variables: RunVariables): string {
  return JSON.stringify(variables)
}

export function servesNextTurn(
  session: ReusableStdioSession,
  wanted: { cwd: string; variables: RunVariables },
  now: number,
): boolean {
  if (session.closed || session.cwd !== wanted.cwd) return false
  if (session.variablesKey !== variablesKeyOf(wanted.variables)) return false
  return session.pendingTurn !== null || session.mcpUsableUntil === null || now < session.mcpUsableUntil
}
