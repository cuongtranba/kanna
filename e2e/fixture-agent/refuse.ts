#!/usr/bin/env bun
import { appendFileSync } from "node:fs"
import { LEAK_PROBE } from "#e2e/fixture-agent/index.ts"

const asIndex = process.argv.indexOf("--as")
const command = asIndex === -1 ? "CLAUDE_EXECUTABLE" : (process.argv[asIndex + 1] ?? "unknown")
const leaked = Object.entries(process.env).flatMap(([key, value]) => (value?.includes(LEAK_PROBE) ? [key] : []))
const logPath = process.env.KANNA_FIXTURE_AGENT_LOG
if (logPath) appendFileSync(logPath, JSON.stringify({ kind: "refused", command, leaked }) + "\n")
process.stderr.write(`${command}: real providers are disabled in the Kanna e2e harness\n`)
process.exit(1)
