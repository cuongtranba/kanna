import { spawn } from "node:child_process"
import { join } from "node:path"
import { startPinnedBrowser } from "#e2e/visual/pinned-browser.ts"

const root = join(import.meta.dirname, "..", "..")
const browser = await startPinnedBrowser()
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => undefined)
const suite = spawn(join(root, "node_modules", ".bin", "vp"), ["test", "run", "-c", join(import.meta.dirname, "vitest.config.ts"), ...process.argv.slice(2)], { cwd: root, stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, ...browser.env } })
const exitCode = await new Promise<number>((resolve) => { suite.on("exit", (code) => { resolve(code ?? 1) }) })
browser.stop()
process.exit(exitCode)
