import { existsSync } from "node:fs"
import { compileAheadOfTime, type AotProgram } from "#scripts/aot-build.ts"

const CLIENT_DIR = "dist/client"

export const SERVER_PROGRAM: AotProgram = {
  entry: "src/server/main.adapter.ts",
  outfile: "dist/server/kanna",
  compile: { aotAllowCodeFromDisk: true, assets: [CLIENT_DIR], trim: { remove: ["cli", "jit"] } },
}

if (import.meta.main) {
  if (!existsSync(`${CLIENT_DIR}/index.html`)) throw new Error(`${CLIENT_DIR} is missing: run bun run build:client first`)
  await compileAheadOfTime(SERVER_PROGRAM)
  process.stdout.write(`build-server: built ${SERVER_PROGRAM.outfile}\n`)
}
