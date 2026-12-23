import { isJsonArray, isJsonObject, type JsonObject, type JsonValue } from "#shared/json.ts"
import type { BeaconScope } from "#shared/beacon-scope.ts"
import { SHA256_HEX, TRANSFER_PROTOCOL } from "#shared/beacon-transfer.ts"
import { oneOf } from "#shared/vocab.ts"

export const BEACON_SOCKET_ROUTE = "/beacon"
export const UPDATE_PROTOCOL = TRANSFER_PROTOCOL + 1
export const BEACON_PROTOCOL_VERSION = UPDATE_PROTOCOL
export const MIN_BEACON_PROTOCOL = 1
export const SCOPE_SYNC_PROTOCOL = 2

export const BEACON_UPDATE_STATES = ["checking", "downloading", "installing", "restarting", "current", "failed"] as const

export type BeaconUpdateState = (typeof BEACON_UPDATE_STATES)[number]

export interface BeaconUpdateStatus {
  state: BeaconUpdateState
  version: string
  message?: string
}

export const BEACON_OSES = ["darwin", "linux", "windows"] as const
export type BeaconOs = (typeof BEACON_OSES)[number]
const isBeaconOs = oneOf(BEACON_OSES)

export type BeaconScopeChange = {
  readRoots?: readonly string[]
  exec?: boolean
  autoRunScripts?: boolean
}

export const BEACON_REFUSALS = ["unknown-beacon", "disabled"] as const
export type BeaconRefusal = (typeof BEACON_REFUSALS)[number]
const isBeaconRefusal = oneOf(BEACON_REFUSALS)

export type BeaconRequest =
  | { op: "exec"; cmd: string; args: readonly string[]; cwd?: string }
  | { op: "script"; body: string }
  | { op: "read"; path: string; offset: number; limit: number }
  | { op: "grep"; root: string; pattern: string }
  | { op: "fetch"; path: string; chunkFrom?: number }
  | { op: "stat"; path: string }
  | { op: "glob"; path: string }
  | { op: "upload"; path: string; ticket: string }
  | { op: "download"; path: string; ticket: string; size: number; sha256: string; overwrite: boolean }

export type BeaconFrame =
  | { kind: "hello"; beaconId: string; protocolVersion: number; beaconVersion: string; os: BeaconOs }
  | { kind: "incompatible"; minSupported: number; downloadUrl?: string; serverVersion?: string }
  | { kind: "challenge"; nonce: string }
  | { kind: "auth"; signature: string }
  | { kind: "ready"; scope: BeaconScope; protocolVersion?: number; serverVersion?: string }
  | { kind: "refused"; reason: BeaconRefusal }
  | { kind: "scope"; scope: BeaconScope }
  | { kind: "set-scope"; change: BeaconScopeChange }
  | { kind: "unpair" }
  | { kind: "ping" }
  | { kind: "pong" }
  | { kind: "request"; id: string; request: BeaconRequest }
  | { kind: "stdout"; id: string; chunk: string }
  | { kind: "stderr"; id: string; chunk: string }
  | { kind: "exit"; id: string; code: number }
  | { kind: "result"; id: string; result: JsonValue }
  | { kind: "error"; id: string; message: string }
  | { kind: "update" }
  | ({ kind: "update_status" } & BeaconUpdateStatus)

export type BeaconResponseFrame = Extract<BeaconFrame, { kind: "stdout" | "stderr" | "result" | "exit" | "error" }>

export function isBeaconResponseFrame(frame: BeaconFrame): frame is BeaconResponseFrame {
  switch (frame.kind) {
    case "stdout":
    case "stderr":
    case "result":
    case "exit":
    case "error":
      return true
    default:
      return false
  }
}

export function isSupportedProtocol(version: number): boolean {
  return version >= MIN_BEACON_PROTOCOL && version <= BEACON_PROTOCOL_VERSION
}

function readString(object: JsonObject, key: string): string | null {
  const value = object[key]
  return typeof value === "string" ? value : null
}

function readNumber(object: JsonObject, key: string): number | null {
  const value = object[key]
  return typeof value === "number" ? value : null
}

function readBoolean(object: JsonObject, key: string): boolean | null {
  const value = object[key]
  return typeof value === "boolean" ? value : null
}

function isString(value: JsonValue): value is string {
  return typeof value === "string"
}

function readStringList(object: JsonObject, key: string): readonly string[] | null {
  const value = object[key]
  if (!isJsonArray(value)) return null
  return value.every(isString) ? value : null
}

function readOptionalString(object: JsonObject, key: string): string | undefined | null {
  if (!(key in object)) return undefined
  return readString(object, key)
}

function readOptionalNumber(object: JsonObject, key: string): number | undefined | null {
  if (!(key in object)) return undefined
  return readNumber(object, key)
}

function readOs(object: JsonObject): BeaconOs | null {
  const value = readString(object, "os")
  return isBeaconOs(value) ? value : null
}

type BeaconScopeFieldsRead = { [K in keyof BeaconScope]: BeaconScope[K] | null }

function isCompleteScope(fields: BeaconScopeFieldsRead): fields is BeaconScopeFieldsRead & BeaconScope {
  return Object.values(fields).every((field) => field !== null)
}

function parseBeaconScope(value: JsonValue): BeaconScope | null {
  if (!isJsonObject(value)) return null
  const fields: BeaconScopeFieldsRead = {
    exec: readBoolean(value, "exec"),
    execAllowlist: readStringList(value, "execAllowlist"),
    autoRunScripts: readBoolean(value, "autoRunScripts"),
    trustedScriptHashes: "trustedScriptHashes" in value ? readStringList(value, "trustedScriptHashes") : [],
    readRoots: readStringList(value, "readRoots"),
    writeRoots: readStringList(value, "writeRoots"),
    perCallTimeoutMs: readNumber(value, "perCallTimeoutMs"),
    outputByteCap: readNumber(value, "outputByteCap"),
    maxConcurrent: readNumber(value, "maxConcurrent"),
  }
  return isCompleteScope(fields) ? fields : null
}

function parseExecRequest(object: JsonObject): BeaconRequest | null {
  const cmd = readString(object, "cmd")
  const args = readStringList(object, "args")
  const cwd = readOptionalString(object, "cwd")
  if (cmd === null || args === null || cwd === null) return null
  return cwd === undefined ? { op: "exec", cmd, args } : { op: "exec", cmd, args, cwd }
}

function parseReadRequest(object: JsonObject): BeaconRequest | null {
  const path = readString(object, "path")
  const offset = readNumber(object, "offset")
  const limit = readNumber(object, "limit")
  if (path === null || offset === null || limit === null) return null
  return { op: "read", path, offset, limit }
}

function parseGrepRequest(object: JsonObject): BeaconRequest | null {
  const root = readString(object, "root")
  const pattern = readString(object, "pattern")
  if (root === null || pattern === null) return null
  return { op: "grep", root, pattern }
}

function parseFetchRequest(object: JsonObject): BeaconRequest | null {
  const path = readString(object, "path")
  const chunkFrom = readOptionalNumber(object, "chunkFrom")
  if (path === null || chunkFrom === null) return null
  return chunkFrom === undefined ? { op: "fetch", path } : { op: "fetch", path, chunkFrom }
}

function readTicket(object: JsonObject): string | null {
  const ticket = readString(object, "ticket")
  return ticket === null || ticket === "" ? null : ticket
}

function parseUploadRequest(object: JsonObject): BeaconRequest | null {
  const path = readString(object, "path")
  const ticket = readTicket(object)
  if (path === null || ticket === null) return null
  return { op: "upload", path, ticket }
}

function parseDownloadRequest(object: JsonObject): BeaconRequest | null {
  const path = readString(object, "path")
  const ticket = readTicket(object)
  const size = readNumber(object, "size")
  const sha256 = readString(object, "sha256")
  const overwrite = readBoolean(object, "overwrite")
  if (path === null || ticket === null || size === null || sha256 === null || overwrite === null) return null
  if (!Number.isInteger(size) || size < 0 || !SHA256_HEX.test(sha256)) return null
  return { op: "download", path, ticket, size, sha256, overwrite }
}

function parseBeaconRequest(value: JsonValue): BeaconRequest | null {
  if (!isJsonObject(value)) return null
  switch (readString(value, "op")) {
    case "exec":
      return parseExecRequest(value)
    case "script": {
      const body = readString(value, "body")
      return body === null ? null : { op: "script", body }
    }
    case "read":
      return parseReadRequest(value)
    case "grep":
      return parseGrepRequest(value)
    case "fetch":
      return parseFetchRequest(value)
    case "stat": {
      const path = readString(value, "path")
      return path === null ? null : { op: "stat", path }
    }
    case "glob": {
      const path = readString(value, "path")
      return path === null ? null : { op: "glob", path }
    }
    case "upload":
      return parseUploadRequest(value)
    case "download":
      return parseDownloadRequest(value)
    default:
      return null
  }
}

function parseHello(object: JsonObject): BeaconFrame | null {
  const beaconId = readString(object, "beaconId")
  const protocolVersion = readNumber(object, "protocolVersion")
  const beaconVersion = readString(object, "beaconVersion")
  const os = readOs(object)
  if (beaconId === null || protocolVersion === null || beaconVersion === null || os === null) return null
  return { kind: "hello", beaconId, protocolVersion, beaconVersion, os }
}

function parseIncompatible(object: JsonObject): BeaconFrame | null {
  const minSupported = readNumber(object, "minSupported")
  const downloadUrl = readOptionalString(object, "downloadUrl")
  const serverVersion = readOptionalString(object, "serverVersion")
  if (minSupported === null || downloadUrl === null || serverVersion === null) return null
  return {
    kind: "incompatible",
    minSupported,
    ...(downloadUrl === undefined ? {} : { downloadUrl }),
    ...(serverVersion === undefined ? {} : { serverVersion }),
  }
}

function parseReady(object: JsonObject): BeaconFrame | null {
  const scope = parseBeaconScope(object.scope)
  const protocolVersion = readOptionalNumber(object, "protocolVersion")
  const serverVersion = readOptionalString(object, "serverVersion")
  if (scope === null || protocolVersion === null || serverVersion === null) return null
  return {
    kind: "ready",
    scope,
    ...(protocolVersion === undefined ? {} : { protocolVersion }),
    ...(serverVersion === undefined ? {} : { serverVersion }),
  }
}

function readUpdateState(object: JsonObject): BeaconUpdateState | null {
  const value = readString(object, "state")
  return BEACON_UPDATE_STATES.find((state) => state === value) ?? null
}

function parseBeaconUpdateStatus(object: JsonObject): BeaconUpdateStatus | null {
  const state = readUpdateState(object)
  const version = readString(object, "version")
  const message = readOptionalString(object, "message")
  if (state === null || version === null || message === null) return null
  return message === undefined ? { state, version } : { state, version, message }
}

function parseUpdateStatus(object: JsonObject): BeaconFrame | null {
  const status = parseBeaconUpdateStatus(object)
  return status === null ? null : { kind: "update_status", ...status }
}

function parseScopeFrame(object: JsonObject): BeaconFrame | null {
  const scope = parseBeaconScope(object.scope)
  return scope === null ? null : { kind: "scope", scope }
}

function readOptionalBoolean(object: JsonObject, key: string): boolean | undefined | null {
  if (!(key in object)) return undefined
  return readBoolean(object, key)
}

function readOptionalStringList(object: JsonObject, key: string): readonly string[] | undefined | null {
  if (!(key in object)) return undefined
  return readStringList(object, key)
}

function parseScopeChange(value: JsonValue): BeaconScopeChange | null {
  if (!isJsonObject(value)) return null
  const readRoots = readOptionalStringList(value, "readRoots")
  const exec = readOptionalBoolean(value, "exec")
  const autoRunScripts = readOptionalBoolean(value, "autoRunScripts")
  if (readRoots === null || exec === null || autoRunScripts === null) return null
  return {
    ...(readRoots === undefined ? {} : { readRoots }),
    ...(exec === undefined ? {} : { exec }),
    ...(autoRunScripts === undefined ? {} : { autoRunScripts }),
  }
}

function parseSetScope(object: JsonObject): BeaconFrame | null {
  const change = parseScopeChange(object.change)
  return change === null ? null : { kind: "set-scope", change }
}

function parseRefused(object: JsonObject): BeaconFrame | null {
  const reason = readString(object, "reason")
  return isBeaconRefusal(reason) ? { kind: "refused", reason } : null
}

function parseRequestFrame(object: JsonObject): BeaconFrame | null {
  const id = readString(object, "id")
  const request = parseBeaconRequest(object.request)
  if (id === null || request === null) return null
  return { kind: "request", id, request }
}

function parseOutputFrame(object: JsonObject, kind: "stdout" | "stderr"): BeaconFrame | null {
  const id = readString(object, "id")
  const chunk = readString(object, "chunk")
  if (id === null || chunk === null) return null
  return { kind, id, chunk }
}

function parseExit(object: JsonObject): BeaconFrame | null {
  const id = readString(object, "id")
  const code = readNumber(object, "code")
  if (id === null || code === null) return null
  return { kind: "exit", id, code }
}

function parseResult(object: JsonObject): BeaconFrame | null {
  const id = readString(object, "id")
  if (id === null || !("result" in object)) return null
  return { kind: "result", id, result: object.result }
}

function parseErrorFrame(object: JsonObject): BeaconFrame | null {
  const id = readString(object, "id")
  const message = readString(object, "message")
  if (id === null || message === null) return null
  return { kind: "error", id, message }
}

export function parseBeaconFrame(value: JsonValue): BeaconFrame | null {
  if (!isJsonObject(value)) return null
  switch (readString(value, "kind")) {
    case "hello":
      return parseHello(value)
    case "incompatible":
      return parseIncompatible(value)
    case "challenge": {
      const nonce = readString(value, "nonce")
      return nonce === null ? null : { kind: "challenge", nonce }
    }
    case "auth": {
      const signature = readString(value, "signature")
      return signature === null ? null : { kind: "auth", signature }
    }
    case "ready":
      return parseReady(value)
    case "refused":
      return parseRefused(value)
    case "scope":
      return parseScopeFrame(value)
    case "set-scope":
      return parseSetScope(value)
    case "unpair":
      return { kind: "unpair" }
    case "ping":
      return { kind: "ping" }
    case "pong":
      return { kind: "pong" }
    case "request":
      return parseRequestFrame(value)
    case "stdout":
      return parseOutputFrame(value, "stdout")
    case "stderr":
      return parseOutputFrame(value, "stderr")
    case "exit":
      return parseExit(value)
    case "result":
      return parseResult(value)
    case "error":
      return parseErrorFrame(value)
    case "update":
      return { kind: "update" }
    case "update_status":
      return parseUpdateStatus(value)
    default:
      return null
  }
}
