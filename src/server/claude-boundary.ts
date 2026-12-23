import path from "node:path"
import { homedir } from "node:os"
import type { HookCallbackMatcher, HookInput, HookJSONOutput, SandboxSettings, Settings } from "@anthropic-ai/claude-agent-sdk"
import type { JsonObject } from "#shared/json.ts"
import { toJsonObject } from "#server/json-boundary.ts"
import { isInsideAny } from "#server/path-containment.ts"
import type { HarnessBoundary } from "#server/harness-boundary.ts"

export interface BoundaryFs {
  realpath(p: string): string
  exists(p: string): boolean
}

function realpathOrSelf(root: string, fs: BoundaryFs): string {
  try {
    return fs.realpath(root)
  } catch {
    return root
  }
}

function withRealpaths(roots: readonly string[], fs: BoundaryFs): string[] {
  return [...new Set([...roots, ...roots.map((root) => realpathOrSelf(root, fs))])]
}

export interface ClaudeWorkingDirectories {
  readonly additionalDirectories: readonly string[]
  readonly settings: Settings | null
}

export function claudeWorkingDirectories(
  boundary: HarnessBoundary | undefined,
  cwd: string,
  additionalDirectories: readonly string[],
  fs: BoundaryFs,
): ClaudeWorkingDirectories {
  if (boundary?.kind !== "workspace") return { additionalDirectories, settings: null }
  const sessionDirectory = path.resolve(cwd)
  const added = [...new Set([...additionalDirectories, ...boundary.writeRoots])]
    .filter((root) => path.resolve(root) !== sessionDirectory)
  return {
    additionalDirectories: added,
    settings: {
      permissions: {
        blockWritesOutsideWorkingDirectories: true,
        workingDirectoriesAsGiven: [...new Set([sessionDirectory, ...added].map((root) => realpathOrSelf(root, fs)))],
      },
    },
  }
}

export function claudeSandboxSettings(boundary: HarnessBoundary, fs: BoundaryFs): SandboxSettings {
  const readRoots = boundary.readRoots === null ? null : withRealpaths(boundary.readRoots, fs)
  return {
    enabled: true,
    failIfUnavailable: true,
    autoAllowBashIfSandboxed: true,
    allowUnsandboxedCommands: false,
    filesystem: {
      allowWrite: withRealpaths(boundary.writeRoots, fs),
      ...(readRoots === null ? {} : { denyRead: [homedir()], allowRead: readRoots }),
    },
    ...(boundary.allowedDomains === null
      ? {}
      : { network: { allowedDomains: [...boundary.allowedDomains], strictAllowlist: true } }),
  }
}

const WRITE_PATH_FIELDS: Readonly<Record<string, string>> = {
  Write: "file_path",
  Edit: "file_path",
  MultiEdit: "file_path",
  NotebookEdit: "notebook_path",
}

const READ_PATH_FIELDS: Readonly<Record<string, string>> = {
  Read: "file_path",
  Glob: "path",
  Grep: "path",
}

const GLOB_CHARS = /[*?[{]/

function stringField(input: JsonObject, field: string): string | undefined {
  const value = input[field]
  return typeof value === "string" && value !== "" ? value : undefined
}

function globStaticPrefix(pattern: string): string {
  const segments = pattern.split("/")
  const fixed = segments.findIndex((segment) => GLOB_CHARS.test(segment))
  const prefix = (fixed === -1 ? segments : segments.slice(0, fixed)).join("/")
  if (prefix !== "") return prefix
  return pattern.startsWith("/") ? "/" : "."
}

function absolutePath(raw: string, cwd: string): string {
  if (raw === "~") return homedir()
  if (raw.startsWith("~/")) return path.join(homedir(), raw.slice(2))
  return path.resolve(cwd, raw)
}

function canonicalPath(target: string, fs: BoundaryFs): string | null {
  try {
    return fs.realpath(target)
  } catch {
    if (fs.exists(target)) return null
    const parent = path.dirname(target)
    if (parent === target) return null
    const canonicalParent = canonicalPath(parent, fs)
    return canonicalParent === null ? null : path.join(canonicalParent, path.basename(target))
  }
}

function domainAllowed(host: string, allowed: readonly string[]): boolean {
  return allowed.some((entry) => {
    if (!entry.startsWith("*.")) return host === entry
    return host.endsWith(entry.slice(1))
  })
}

function deny(reason: string): HookJSONOutput {
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } }
}

function boundaryName(boundary: HarnessBoundary): string {
  return boundary.kind === "workspace" ? "this project's workspace boundary" : "this subagent's allowed paths"
}

function violation(boundary: HarnessBoundary, toolName: string, verb: string, target: string, roots: readonly string[]): HookJSONOutput {
  const hint = boundary.kind === "workspace"
    ? " To allow more, change the project's Harness boundary in the sidebar menu."
    : ""
  return deny(`${toolName} is blocked by ${boundaryName(boundary)}: it may only ${verb} inside ${roots.join(", ")}, and ${target} is outside.${hint}`)
}

function checkPath(
  boundary: HarnessBoundary,
  fs: BoundaryFs,
  toolName: string,
  verb: string,
  raw: string,
  cwd: string,
  roots: readonly string[],
): HookJSONOutput | null {
  const target = absolutePath(raw, cwd)
  const canonical = canonicalPath(target, fs)
  if (canonical !== null && isInsideAny(withRealpaths(roots, fs), canonical)) return null
  return violation(boundary, toolName, verb, canonical ?? target, roots)
}

function checkFileTool(boundary: HarnessBoundary, fs: BoundaryFs, toolName: string, input: JsonObject, cwd: string): HookJSONOutput | null {
  if (boundary.kind === "workspace") return null
  const writeField = WRITE_PATH_FIELDS[toolName]
  if (writeField !== undefined) {
    const raw = stringField(input, writeField)
    if (raw === undefined) return deny(`${toolName} is blocked by ${boundaryName(boundary)}: it named no file to change.`)
    return checkPath(boundary, fs, toolName, "change files", raw, cwd, boundary.writeRoots)
  }
  const readField = READ_PATH_FIELDS[toolName]
  if (readField === undefined || boundary.readRoots === null) return null
  const explicit = stringField(input, readField)
  const searched = explicit ?? (toolName === "Glob" ? stringField(input, "pattern") : undefined)
  const raw = explicit === undefined && searched !== undefined ? globStaticPrefix(searched) : searched ?? cwd
  return checkPath(boundary, fs, toolName, "read files", raw, cwd, boundary.readRoots)
}

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return null
  }
}

function checkFetch(boundary: HarnessBoundary, toolName: string, input: JsonObject): HookJSONOutput | null {
  if (toolName !== "WebFetch" || boundary.allowedDomains === null) return null
  const raw = stringField(input, "url")
  const host = raw === undefined ? null : hostnameOf(raw)
  if (host !== null && domainAllowed(host, boundary.allowedDomains)) return null
  const listed = boundary.allowedDomains.join(", ") || "no domains"
  return deny(`WebFetch is blocked by ${boundaryName(boundary)}: network access is limited to ${listed}, and ${raw ?? "this request"} is not on that list.`)
}

export function buildBoundaryGuardMatcher(boundary: HarnessBoundary, fs: BoundaryFs): HookCallbackMatcher {
  const guard = async (input: HookInput): Promise<HookJSONOutput> => {
    if (input.hook_event_name !== "PreToolUse") return {}
    const toolInput = toJsonObject(input.tool_input ?? {})
    return checkFileTool(boundary, fs, input.tool_name, toolInput, input.cwd)
      ?? checkFetch(boundary, input.tool_name, toolInput)
      ?? {}
  }
  return { hooks: [guard] }
}
