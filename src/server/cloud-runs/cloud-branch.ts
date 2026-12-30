import { join } from "node:path"
import { cardWorktreeDir } from "#server/board-start-work.ts"
import type { PushedCommit, SentAttachment } from "#server/cloud-runs/cloud-report.ts"
import { CloudRunRefused } from "#server/cloud-runs/cloud-run-refused.ts"
import { extractGitHubRepoSlug, formatGitFailure, runGit } from "#server/diff-store.ts"
import {
  addWorktree,
  branchHasFolder,
  listWorktrees,
  localBranchExists,
  readCheckout,
  removeWorktree,
  resolveDefaultWorktreePath,
} from "#server/worktree-store.adapter.ts"

const REMOTE = "origin"
const SESSION_BRANCHES = "claude/*"
const LISTED_FILES = 10
const INLINE_PATCH_LINES = 200
const NETWORK_TIMEOUT_MS = 60_000
const PUSH_TIMEOUT_MS = 5 * 60_000
const FENCE = "````"
const ATTACHMENTS_AUTHOR = ["-c", "user.name=Kanna", "-c", "user.email=kanna@localhost"]

export interface LaunchCheckout {
  readonly folder: string
  readonly headSha: string
  readonly untracked: readonly string[]
  dispose(): Promise<void>
}

export interface RemoteHeads {
  readonly branchHead: string | null
  readonly sessionHeads: string
}

async function git(args: string[], cwd: string, signal?: AbortSignal): Promise<string> {
  const run = await runGit(args, cwd, signal)
  if (run.exitCode !== 0) throw new Error(formatGitFailure(run) || `git ${args[0]} failed`)
  return run.stdout
}

function listFiles(files: readonly string[]): string {
  const rest = files.length - LISTED_FILES
  const shown = files.slice(0, LISTED_FILES).map((file) => `- ${file}`)
  return [...shown, ...(rest > 0 ? [`- and ${rest} more`] : [])].join("\n")
}

export function untrackedNotice(files: readonly string[]): string {
  return `These files are not in git, so the cloud session cannot see them:\n${listFiles(files)}`
}

async function localChanges(root: string): Promise<{ tracked: string[]; untracked: string[] }> {
  const records = (await git(["status", "--porcelain", "-z", "--no-renames"], root)).split("\0").filter(Boolean)
  const tracked: string[] = []
  const untracked: string[] = []
  for (const record of records) (record.startsWith("??") ? untracked : tracked).push(record.slice(3))
  return { tracked, untracked }
}

async function gitHubSlug(root: string): Promise<string | null> {
  const remote = await runGit(["config", "--get", `remote.${REMOTE}.url`], root)
  return remote.exitCode === 0 ? extractGitHubRepoSlug(remote.stdout.trim()) : null
}

async function newWorktreePath(root: string, branch: string): Promise<string> {
  const taken = new Set((await listWorktrees(root)).map((worktree) => worktree.path))
  return resolveDefaultWorktreePath(root, cardWorktreeDir(root), branch, taken)
}

export async function openLaunchCheckout(folder: string, branch: string): Promise<LaunchCheckout> {
  const checkout = await readCheckout(folder)
  if (!checkout) throw new CloudRunRefused("Claude cloud needs a git repository with at least one commit. This folder is not one.")
  const { root } = checkout
  if (await gitHubSlug(root) === null) {
    throw new CloudRunRefused(`Claude cloud needs a GitHub remote named ${REMOTE}. This repository does not have one.`)
  }
  const { tracked, untracked } = await localChanges(root)
  if (tracked.length > 0) {
    throw new CloudRunRefused(
      `Nothing was sent to Claude cloud: these changes are not committed, and the cloud session would not see them. Commit them first, or run this on This machine.\n${listFiles(tracked)}`,
    )
  }
  const worktree = await addWorktree(root, { kind: "new-branch", branch, path: await newWorktreePath(root, branch) })
  const dispose = async () => {
    await removeWorktree(root, worktree.path, { force: true })
    await git(["branch", "-D", branch], root)
  }
  try {
    await git(["push", REMOTE, `refs/heads/${branch}:refs/heads/${branch}`], root, AbortSignal.timeout(PUSH_TIMEOUT_MS))
  } catch (error) {
    await dispose()
    throw error
  }
  return { folder: worktree.path, headSha: worktree.sha, untracked, dispose }
}

export async function pushAttachments(folder: string, branch: string, attachments: readonly SentAttachment[]): Promise<void> {
  const entries: string[] = []
  for (const { name, localPath } of attachments) {
    const blob = await runGit(["hash-object", "-w", "--", localPath], folder)
    if (blob.exitCode !== 0) {
      throw new CloudRunRefused(`Nothing was sent to Claude cloud: the attached file ${name} could not be read on this machine. Attach it again.`)
    }
    entries.push(`100644 blob ${blob.stdout.trim()}\t${name}\0`)
  }
  const tree = await runGit(["mktree", "-z"], folder, undefined, entries.join(""))
  if (tree.exitCode !== 0) throw new Error(formatGitFailure(tree) || "git mktree failed")
  const commit = await git([...ATTACHMENTS_AUTHOR, "commit-tree", tree.stdout.trim(), "-m", "Files attached to a Kanna cloud run"], folder)
  await git(["push", REMOTE, `${commit.trim()}:refs/heads/${branch}`], folder, AbortSignal.timeout(PUSH_TIMEOUT_MS))
}

export async function deleteRemoteBranch(folder: string, branch: string): Promise<void> {
  await git(["push", REMOTE, "--delete", `refs/heads/${branch}`], folder, AbortSignal.timeout(NETWORK_TIMEOUT_MS))
}

export async function readRemoteHeads(repo: string, branch: string): Promise<RemoteHeads | null> {
  const wanted = `refs/heads/${branch}`
  const run = await runGit(["ls-remote", "--heads", REMOTE, wanted, `refs/heads/${SESSION_BRANCHES}`], repo, AbortSignal.timeout(NETWORK_TIMEOUT_MS))
    .catch(() => null)
  if (run?.exitCode !== 0) return null
  const lines = run.stdout.split("\n").filter(Boolean)
  const own = lines.find((line) => line.endsWith(`\t${wanted}`))
  return { branchHead: own?.split("\t")[0] ?? null, sessionHeads: lines.filter((line) => line !== own).join("\n") }
}

export async function findSessionBranch(repo: string, messageLine: string): Promise<{ branch: string; sha: string } | null> {
  const tracking = `refs/remotes/${REMOTE}/`
  await git(
    ["fetch", "--no-tags", REMOTE, `+refs/heads/${SESSION_BRANCHES}:${tracking}${SESSION_BRANCHES}`],
    repo,
    AbortSignal.timeout(NETWORK_TIMEOUT_MS),
  )
  const commit = (await git(
    ["log", "-1", "--format=%H", "--fixed-strings", `--grep=${messageLine}`, `--remotes=${REMOTE}/${SESSION_BRANCHES}`],
    repo,
  )).trim()
  if (commit === "") return null
  const refs = await git(["for-each-ref", "--count=1", `--contains=${commit}`, "--format=%(objectname) %(refname)", `${tracking}${SESSION_BRANCHES}`], repo)
  const [sha, ref] = refs.trim().split(" ")
  return sha && ref ? { sha, branch: ref.slice(tracking.length) } : null
}

async function fetchBranch(repo: string, branch: string): Promise<string> {
  const tracking = `refs/remotes/${REMOTE}/${branch}`
  await git(["fetch", "--no-tags", REMOTE, `+refs/heads/${branch}:${tracking}`], repo, AbortSignal.timeout(NETWORK_TIMEOUT_MS))
  return tracking
}

export async function fetchCommits(repo: string, branch: string, since: string): Promise<PushedCommit[]> {
  const tracking = await fetchBranch(repo, branch)
  const log = await git(["log", "--reverse", "--format=%H%x1f%B%x1e", `${since}..${tracking}`], repo)
  return log.split("\u001e").flatMap((record) => {
    const [sha, message] = record.trim().split("\u001f")
    return sha && message !== undefined ? [{ sha, message: message.trim() }] : []
  })
}

export async function describeChanges(repo: string, branch: string, from: string, to: string): Promise<string> {
  if ((await git(["diff", "--name-only", from, to], repo)).trim() === "") return "No files changed."
  const slug = await gitHubSlug(repo)
  const link = slug === null ? "" : `\n\n[See the changes on GitHub](https://github.com/${slug}/compare/${from}...${branch})`
  const patch = (await git(["diff", "--no-color", "--no-ext-diff", from, to], repo)).trimEnd()
  const small = patch.split("\n").length <= INLINE_PATCH_LINES && !patch.includes(FENCE)
  const body = small ? patch : (await git(["diff", "--stat=100", from, to], repo)).trimEnd()
  return `${FENCE}${small ? "diff" : ""}\n${body}\n${FENCE}${link}`
}

export async function openBranchHere(folder: string, branch: string): Promise<{ root: string; folder: string }> {
  const checkout = await readCheckout(folder)
  if (!checkout) throw new Error("The chat's folder is no longer a git checkout.")
  const { root, subfolder } = checkout
  const tracking = await fetchBranch(root, branch)
  const kept = await branchHasFolder(root, tracking, subfolder) ? subfolder : ""
  const existing = (await listWorktrees(root)).find((worktree) => worktree.branch === branch)
  if (existing) {
    await git(["merge", "--ff-only", `${REMOTE}/${branch}`], existing.path)
    return { root: existing.path, folder: join(existing.path, kept) }
  }
  const path = await newWorktreePath(root, branch)
  const worktree = await localBranchExists(root, branch)
    ? await addWorktree(root, { kind: "existing-branch", branch, path })
    : await addWorktree(root, { kind: "new-branch", branch, path, base: `${REMOTE}/${branch}` })
  return { root: worktree.path, folder: join(worktree.path, kept) }
}
