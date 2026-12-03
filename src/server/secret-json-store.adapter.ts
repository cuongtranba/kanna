import { readFileSync } from "node:fs"
import { chmod, link, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises"
import { join } from "node:path"

const SECRET_FILE_MODE = 0o600

export interface SecretJsonStore<Item> {
  load(): Promise<Item[]>
  save(items: readonly Item[]): Promise<void>
}

export interface SecretDocumentStore<Doc> {
  load(): Promise<Doc>
  loadSync(): Doc
  save(doc: Doc): Promise<void>
  createOnce(doc: Doc): Promise<boolean>
}

async function writeSecretTemp(dataDir: string, tempPath: string, text: string): Promise<void> {
  await mkdir(dataDir, { recursive: true })
  await writeFile(tempPath, text, { mode: SECRET_FILE_MODE })
  await chmod(tempPath, SECRET_FILE_MODE)
}

export function createSecretJsonStore<Item>(
  dataDir: string,
  fileName: string,
  key: string,
  parse: (text: string) => Item[],
): SecretJsonStore<Item> {
  const path = join(dataDir, fileName)
  const tempPath = `${path}.tmp`
  return {
    async load() {
      try {
        return parse(await readFile(path, "utf8"))
      } catch {
        return []
      }
    },
    async save(items) {
      await writeSecretTemp(dataDir, tempPath, JSON.stringify({ [key]: items }, null, 2))
      await rename(tempPath, path)
    },
  }
}

export function createSecretDocumentStore<Doc>(
  dataDir: string,
  fileName: string,
  parse: (text: string) => Doc,
  empty: () => Doc,
): SecretDocumentStore<Doc> {
  const path = join(dataDir, fileName)
  const tempPath = `${path}.tmp`
  return {
    async load() {
      try {
        return parse(await readFile(path, "utf8"))
      } catch {
        return empty()
      }
    },
    loadSync() {
      try {
        return parse(readFileSync(path, "utf8"))
      } catch {
        return empty()
      }
    },
    async save(doc) {
      await writeSecretTemp(dataDir, tempPath, JSON.stringify(doc, null, 2))
      await rename(tempPath, path)
    },
    async createOnce(doc) {
      const onceTempPath = `${path}.${crypto.randomUUID()}.tmp`
      await writeSecretTemp(dataDir, onceTempPath, JSON.stringify(doc, null, 2))
      try {
        await link(onceTempPath, path)
        return true
      } catch {
        return false
      } finally {
        await unlink(onceTempPath)
      }
    },
  }
}
