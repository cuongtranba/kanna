import { realpathSync } from "node:fs"
import path from "node:path"
import type { RealpathFn } from "#server/paths.ts"

const MAX_SANITIZED_LENGTH = 200

function djb2Hash(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0
  }
  return hash
}

function sanitizePath(name: string): string {
  const sanitized = name.replace(/[^a-zA-Z0-9]/g, "-")
  if (sanitized.length <= MAX_SANITIZED_LENGTH) return sanitized
  return `${sanitized.slice(0, MAX_SANITIZED_LENGTH)}-${Math.abs(djb2Hash(name)).toString(36)}`
}

export function encodeCwd(cwd: string, realpath: RealpathFn = realpathSync): string {
  const real = realpath(cwd)
  const normalized = real.normalize("NFC")
  return sanitizePath(normalized)
}

export function claudeProjectsRoot(homeDir: string): string {
  return path.join(homeDir, ".claude", "projects")
}

export function computeProjectDir(args: {
  homeDir: string
  cwd: string
}): string {
  return path.join(claudeProjectsRoot(args.homeDir), encodeCwd(args.cwd))
}

export function computeWorkflowsDir(args: {
  homeDir: string
  cwd: string
  sessionId: string
}): string {
  return path.join(
    computeProjectDir({ homeDir: args.homeDir, cwd: args.cwd }),
    args.sessionId,
    "workflows",
  )
}
