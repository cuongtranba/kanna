---
target: ref-side-effect-adapter
scope: block
base: ref-side-effect-adapter#n16898@v1:sha256:039e5f1bf284ac34d73d303802ee5439890553720668ead707ab96e7e28d016d
---

ts
// src/server/machine-name.adapter.ts
import { hostname } from "node:os"
import process from "node:process"
import { spawnSync } from "node:child_process"

function runAndRead(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: "utf8" })
  if (result.status !== 0) return null
  const value = result.stdout.trim()
  return value || null
}

export function getMachineDisplayName() {
  if (process.platform === "darwin") {
    const computerName = runAndRead("scutil", ["--get", "ComputerName"])
    if (computerName) {
      return computerName
    }
  }

  const rawHostname = hostname().trim()
  return rawHostname.replace(/\.local$|\.lan$/i, "") || "This Machine"
}
