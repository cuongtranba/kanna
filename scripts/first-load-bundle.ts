import { gzipSync } from "node:zlib"

export interface FirstLoadFile {
  readonly path: string
  readonly gzipBytes: number
}

export interface FirstLoad {
  readonly files: readonly FirstLoadFile[]
  readonly gzipBytes: number
}

const TAG = /<(script|link)\b([^>]*)>/gi
const ATTRIBUTE = /([\w-]+)\s*=\s*"([^"]*)"/g

function attributesOf(tag: string): ReadonlyMap<string, string> {
  return new Map(Array.from(tag.matchAll(ATTRIBUTE), (match) => [match[1].toLowerCase(), match[2]]))
}

function firstLoadPaths(html: string): string[] {
  let entry: string | undefined
  const preloads: string[] = []
  for (const [, name, rawAttributes] of html.matchAll(TAG)) {
    const attributes = attributesOf(rawAttributes)
    const isScript = name.toLowerCase() === "script"
    const source = isScript ? attributes.get("src") : attributes.get("href")
    if (source === undefined || !source.endsWith(".js")) continue
    if (isScript) entry ??= source
    else if (attributes.get("rel") === "modulepreload") preloads.push(source)
  }
  if (entry === undefined) {
    throw new Error("Client entry script was not found in dist/client/index.html")
  }
  return Array.from(new Set([entry, ...preloads]), (source) => source.replace(/^\//, ""))
}

export function measureFirstLoad(html: string, readAsset: (path: string) => Uint8Array): FirstLoad {
  const files = firstLoadPaths(html).map((path) => ({
    path,
    gzipBytes: gzipSync(readAsset(path)).byteLength,
  }))
  return { files, gzipBytes: files.reduce((sum, file) => sum + file.gzipBytes, 0) }
}
