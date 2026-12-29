
import { readFile } from "node:fs/promises"
import path from "node:path"

import { tryRunGit } from "#server/git-runner.adapter.ts"
import { confinePathToDir } from "#server/input-validation.ts"

async function git(args: string[], cwd: string): Promise<{ ok: boolean; stdout: string }> {
  const run = await tryRunGit(args, cwd)
  return run === null ? { ok: false, stdout: "" } : { ok: run.exitCode === 0, stdout: run.stdout.trim() }
}

export async function isWorktreeOfSameRepo(projectCwd: string, workdir: string): Promise<boolean> {
  const [project, target] = await Promise.all([
    git(["rev-parse", "--path-format=absolute", "--git-common-dir"], projectCwd),
    git(["rev-parse", "--path-format=absolute", "--git-common-dir"], workdir),
  ])
  if (!project.ok || !target.ok) return false
  if (project.stdout.length === 0 || target.stdout.length === 0) return false
  return path.resolve(project.stdout) === path.resolve(target.stdout)
}

export async function projectWorktreeRoot(projectCwd: string, folder: string): Promise<string | null> {
  if (!(await isWorktreeOfSameRepo(projectCwd, folder))) return null
  const root = await git(["rev-parse", "--show-toplevel"], folder)
  return root.ok && root.stdout !== "" ? root.stdout : null
}

export async function readOracleScript(
  workdirAbs: string,
  scriptPath: string,
): Promise<string | null> {
  const confined = confinePathToDir(scriptPath, workdirAbs, "verify script")
  if ("error" in confined) return null
  try {
    return await readFile(confined.abs, "utf8")
  } catch {
    return null
  }
}
