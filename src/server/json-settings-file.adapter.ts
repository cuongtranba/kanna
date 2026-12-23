import { randomUUID } from "node:crypto"
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { isErrnoException } from "#shared/errors.ts"
import type { JsonValue } from "#shared/json.ts"

export interface JsonSettingsFileReader<Snapshot> {
  label: string
  defaults: (warning: string | null) => Snapshot
  normalize: (value: JsonValue) => Snapshot
}

export interface JsonSettingsFileReadOptions {
  strict?: boolean
}

async function readTextOrNull(filePath: string, strict: boolean): Promise<string | null> {
  try {
    return await readFile(filePath, "utf8")
  } catch (error) {
    if (!strict && isErrnoException(error) && error.code === "ENOENT") return null
    throw error
  }
}

export async function readJsonSettingsFile<Snapshot>(
  filePath: string,
  reader: JsonSettingsFileReader<Snapshot>,
  options: JsonSettingsFileReadOptions = {},
): Promise<Snapshot> {
  const strict = options.strict === true
  const text = await readTextOrNull(filePath, strict)
  if (text === null) return reader.defaults(null)
  if (!text.trim()) return reader.defaults(`${reader.label} file was empty. Using defaults.`)
  let parsed: JsonValue
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    if (!strict && error instanceof SyntaxError) return reader.defaults(`${reader.label} file is invalid JSON. Using defaults.`)
    throw error
  }
  return reader.normalize(parsed)
}

const pendingWrites = new Map<string, Promise<void>>()

async function replaceFile(filePath: string, text: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true })
  const tempPath = `${filePath}.${randomUUID()}.tmp`
  try {
    await writeFile(tempPath, text, "utf8")
    await rename(tempPath, filePath)
  } catch (error) {
    await rm(tempPath, { force: true })
    throw error
  }
}

export function writeJsonSettingsFile(filePath: string, value: JsonValue): Promise<void> {
  const target = path.resolve(filePath)
  const text = `${JSON.stringify(value, null, 2)}\n`
  const write = (pendingWrites.get(target) ?? Promise.resolve()).then(() => replaceFile(target, text))
  const settled = write.then(() => undefined, () => undefined)
  pendingWrites.set(target, settled)
  void settled.then(() => {
    if (pendingWrites.get(target) === settled) pendingWrites.delete(target)
  })
  return write
}
