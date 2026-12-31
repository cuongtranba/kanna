import { fileNameOfPath, shortenHomePath } from "#client/lib/pathUtils.ts"

export interface BranchLabelInput {
  hasGitRepo?: boolean
  gitStatus?: "unknown" | "ready" | "no_repo"
  localPath?: string
  branchName?: string
  homeDir?: string
}

function displayPath(localPath: string, homeDir?: string): string {
  return homeDir ? shortenHomePath(localPath, homeDir) : fileNameOfPath(localPath)
}

export function branchLabel({
  hasGitRepo = true,
  gitStatus = "unknown",
  localPath,
  branchName,
  homeDir,
}: BranchLabelInput): string | null {
  const branch = checkoutLabel({ hasGitRepo, gitStatus, branchName })
  if (branch === null || !hasGitRepo) return branch
  const path = localPath ? displayPath(localPath, homeDir) : ""
  return path ? `${path} · ${branch}` : branch
}

export function checkoutLabel({
  hasGitRepo = true,
  gitStatus = "unknown",
  branchName,
}: Pick<BranchLabelInput, "hasGitRepo" | "gitStatus" | "branchName">): string | null {
  if (!hasGitRepo) return "Set up Git"
  if (gitStatus === "unknown") return null
  return branchName ?? "Detached HEAD"
}
