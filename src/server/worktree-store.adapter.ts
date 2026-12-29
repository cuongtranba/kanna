import { realpathSync, existsSync } from "node:fs"
import { join } from "node:path"
import { DETACHED_BRANCH, type GitWorktree } from "#shared/types.ts"
import { runGit, formatGitFailure } from "#server/diff-store.ts"

function normalizePath(p: string): string {
  return existsSync(p) ? realpathSync(p) : p
}

export function parseWorktreeList(porcelain: string): GitWorktree[] {
  const blocks = porcelain.split(/\r?\n\r?\n/u).map((b) => b.trim()).filter(Boolean)
  const parsed: Array<GitWorktree | null> = blocks.map((block) => {
    const lines = block.split(/\r?\n/u)
    let path = ""
    let head = ""
    let branch = DETACHED_BRANCH
    let isLocked = false
    let isBare = false
    for (const line of lines) {
      if (line.startsWith("worktree ")) path = line.slice("worktree ".length).trim()
      else if (line.startsWith("HEAD ")) head = line.slice("HEAD ".length).trim()
      else if (line.startsWith("branch ")) {
        const ref = line.slice("branch ".length).trim()
        branch = ref.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : ref
      } else if (line === "detached") branch = DETACHED_BRANCH
      else if (line === "locked" || line.startsWith("locked ")) isLocked = true
      else if (line === "bare") isBare = true
    }
    if (isBare) return null
    if (path === "") return null
    return { path, sha: head, branch, isPrimary: false, isLocked }
  })
  const filtered = parsed.filter((w): w is GitWorktree => w !== null)
  return filtered.map((w, index) => ({ ...w, isPrimary: index === 0 }))
}

export async function listWorktrees(repoRoot: string): Promise<GitWorktree[]> {
  const result = await runGit(["worktree", "list", "--porcelain"], repoRoot)
  if (result.exitCode !== 0) {
    throw new Error(formatGitFailure(result) || "git worktree list failed")
  }
  return parseWorktreeList(result.stdout)
}

export async function readCheckout(folder: string): Promise<{ root: string; subfolder: string } | null> {
  const [root, head, prefix] = await Promise.all([
    runGit(["rev-parse", "--show-toplevel"], folder),
    runGit(["rev-parse", "--verify", "--quiet", "HEAD"], folder),
    runGit(["rev-parse", "--show-prefix"], folder),
  ])
  if (root.exitCode !== 0 || head.exitCode !== 0 || prefix.exitCode !== 0) return null
  return { root: root.stdout.trim(), subfolder: prefix.stdout.trim() }
}

export async function branchHasFolder(root: string, ref: string, subfolder: string): Promise<boolean> {
  return (await runGit(["cat-file", "-e", `${ref}:${subfolder}`], root)).exitCode === 0
}

export type AddWorktreeOpts =
  | { kind: "new-branch"; branch: string; path: string; base?: string }
  | { kind: "existing-branch"; branch: string; path: string }

export async function isDirty(worktreePath: string): Promise<{ dirty: boolean; fileCount: number }> {
  const result = await runGit(["status", "--porcelain", "-z"], worktreePath)
  if (result.exitCode !== 0) {
    throw new Error(formatGitFailure(result) || "git status failed")
  }
  if (result.stdout.length === 0) return { dirty: false, fileCount: 0 }
  const fileCount = result.stdout.split("\0").filter((s) => s.length > 0).length
  return { dirty: fileCount > 0, fileCount }
}

export async function removeWorktree(repoRoot: string, path: string, opts: { force: boolean }): Promise<void> {
  const args = ["worktree", "remove"]
  if (opts.force) args.push("--force")
  args.push(path)
  const result = await runGit(args, repoRoot)
  if (result.exitCode !== 0) {
    throw new Error(formatGitFailure(result) || "git worktree remove failed")
  }
}

export async function localBranchExists(repoRoot: string, branch: string): Promise<boolean> {
  const result = await runGit(["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], repoRoot)
  return result.exitCode === 0
}

export function slugifyBranchForPath(branch: string): string {
  return branch
    .toLowerCase()
    .replace(/[^a-z0-9._/-]+/gu, "-")
    .replace(/[\\/]+/gu, "-")
    .replace(/\.+/gu, "-")
    .replace(/-+/gu, "-")
    .replace(/^-+|-+$/gu, "")
}

export function resolveDefaultWorktreePath(repoRoot: string, dir: string, branch: string, existing: Set<string>): string {
  const slug = slugifyBranchForPath(branch)
  if (slug === "") {
    throw new Error(`branch name "${branch}" produces an empty path slug`)
  }
  const base = join(repoRoot, dir, slug)
  if (!existing.has(base)) return base
  for (let i = 2; ; i++) {
    const candidate = `${base}-${i}`
    if (!existing.has(candidate)) return candidate
  }
}

export async function addWorktree(repoRoot: string, opts: AddWorktreeOpts): Promise<GitWorktree> {
  const args = ["worktree", "add"]
  if (opts.kind === "new-branch") {
    args.push("-b", opts.branch, opts.path)
    if (opts.base) args.push(opts.base)
  } else {
    args.push(opts.path, opts.branch)
  }
  const result = await runGit(args, repoRoot)
  if (result.exitCode !== 0) {
    throw new Error(formatGitFailure(result) || "git worktree add failed")
  }
  const list = await listWorktrees(repoRoot)
  const normalized = normalizePath(opts.path)
  const created = list.find((w) => w.path === normalized || w.path === opts.path)
  if (!created) {
    throw new Error(
      `worktree created but not found in list (requested: ${opts.path}, resolved: ${normalized})`
    )
  }
  return created
}
