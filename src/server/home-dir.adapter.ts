import { homedir } from "node:os"

export function currentHomeDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.HOME ?? homedir()
}
