import { readFileSync } from "node:fs"
import { errorMessage } from "#shared/errors.ts"

export async function loadPackageVersion(): Promise<string> {
  const pkg: { version?: string } = await Bun.file(new URL("../../package.json", import.meta.url)).json()
  return pkg.version ?? "0.0.0"
}

export function getBunVersion(): string {
  return Bun.version
}

export function readSecretFile(filePath: string): string {
  let contents: string
  try {
    contents = readFileSync(filePath, "utf8")
  } catch (error) {
    throw new Error(`Cannot read secret file ${filePath}: ${errorMessage(error)}`, { cause: error })
  }
  const secret = contents.replace(/[\r\n]+$/, "")
  if (!secret) throw new Error(`Secret file ${filePath} is empty`)
  return secret
}
