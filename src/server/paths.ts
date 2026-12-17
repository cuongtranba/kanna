import { homedir } from "node:os"
import path from "node:path"
import { isPathInside } from "#server/path-containment.ts"

export type RealpathFn = (p: string) => string

export function subagentResultsDir(dataDir: string, projectId: string, chatId: string, runId?: string): string {
  const chatResults = path.join(dataDir, "projects", projectId, "chats", chatId, "subagent-results")
  return runId === undefined ? chatResults : path.join(chatResults, runId)
}

export interface ResolvedSubagentRoots {
  cwd: string
  allowedPaths: string[]
}

export type SubagentRootsErrorCode = "INVALID_PATH" | "PATH_ESCAPE" | "EMPTY_ALLOWED_PATHS"

export class SubagentRootsError extends Error {
  constructor(public readonly code: SubagentRootsErrorCode, message: string, public readonly offender?: string) {
    super(message)
    this.name = "SubagentRootsError"
  }
}

export function resolveSubagentRoots(
  parentCwd: string,
  workingDir: string | undefined,
  allowedPaths: string[] | undefined,
  realpath: RealpathFn,
): ResolvedSubagentRoots {
  if (!path.isAbsolute(parentCwd)) {
    throw new SubagentRootsError("INVALID_PATH", "parentCwd must be absolute", parentCwd)
  }
  const canonicalParent = realpath(parentCwd)

  const resolveOne = (raw: string): string => {
    const trimmed = raw.trim()
    if (!trimmed) {
      throw new SubagentRootsError("INVALID_PATH", "Path must not be empty")
    }
    if (path.isAbsolute(trimmed) || trimmed.startsWith("~")) {
      throw new SubagentRootsError("INVALID_PATH", `Path must be relative to parent cwd: ${trimmed}`, trimmed)
    }
    const joined = path.resolve(canonicalParent, trimmed)
    if (!isPathInside(canonicalParent, joined)) {
      throw new SubagentRootsError("PATH_ESCAPE", `Path escapes parent cwd: ${trimmed}`, trimmed)
    }
    const real = realpath(joined)
    if (!isPathInside(canonicalParent, real)) {
      throw new SubagentRootsError("PATH_ESCAPE", `Path resolves outside parent cwd: ${trimmed}`, trimmed)
    }
    return real
  }

  const resolvedCwd = workingDir !== undefined ? resolveOne(workingDir) : canonicalParent

  let resolvedAllowed: string[]
  if (allowedPaths === undefined) {
    resolvedAllowed = [resolvedCwd]
  } else {
    if (allowedPaths.length === 0) {
      throw new SubagentRootsError("EMPTY_ALLOWED_PATHS", "allowedPaths must be non-empty when set")
    }
    resolvedAllowed = allowedPaths.map(resolveOne)
  }

  return { cwd: resolvedCwd, allowedPaths: resolvedAllowed }
}

export function resolveLocalPath(localPath: string) {
  const trimmed = localPath.trim()
  if (!trimmed) {
    throw new Error("Project path is required")
  }
  if (trimmed === "~") {
    return homedir()
  }
  if (trimmed.startsWith("~/")) {
    return path.join(homedir(), trimmed.slice(2))
  }
  return path.resolve(trimmed)
}

const PROJECT_KANNA_DIR = ".kanna"

const PROJECT_KANNA_SUBDIRS = ["uploads", "exports", "outputs"] as const

export type ProjectKannaSubdir = (typeof PROJECT_KANNA_SUBDIRS)[number]

export function projectKannaDir(localPath: string) {
  return path.join(resolveLocalPath(localPath), PROJECT_KANNA_DIR)
}

export function projectKannaSubdir(localPath: string, subdir: ProjectKannaSubdir) {
  return path.join(projectKannaDir(localPath), subdir)
}

export function projectKannaSubdirs(localPath: string): string[] {
  return PROJECT_KANNA_SUBDIRS.map((subdir) => projectKannaSubdir(localPath, subdir))
}

export function getProjectUploadDir(localPath: string) {
  return projectKannaSubdir(localPath, "uploads")
}

export function projectUploadRelativePath(storedName: string) {
  return `./${PROJECT_KANNA_DIR}/uploads/${storedName}`
}

export function getProjectExportDir(localPath: string) {
  return projectKannaSubdir(localPath, "exports")
}
