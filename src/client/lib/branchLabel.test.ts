import { describe, expect, test } from "vite-plus/test"
import { branchLabel, checkoutLabel, type BranchLabelInput } from "#client/lib/branchLabel.ts"

type LabelCase = [title: string, expectation: { input: BranchLabelInput; label: string }]

const withoutHomeDir: LabelCase[] = [
  ["returns 'Set up Git' when hasGitRepo is false", { input: { hasGitRepo: false, localPath: "/foo/bar", branchName: "main" }, label: "Set up Git" }],
  ["returns '<dir> · <branch>' when localPath and branchName supplied", { input: { gitStatus: "ready", localPath: "/Users/x/repo/kanna-feature", branchName: "feat/x" }, label: "kanna-feature · feat/x" }],
  ["uses 'Detached HEAD' when branchName is missing", { input: { gitStatus: "ready", localPath: "/a/b/wt" }, label: "wt · Detached HEAD" }],
  ["returns branch only when localPath is missing", { input: { gitStatus: "ready", branchName: "main" }, label: "main" }],
  ["returns 'Detached HEAD' when both localPath and branchName missing", { input: { gitStatus: "ready" }, label: "Detached HEAD" }],
  ["trims trailing slash from localPath", { input: { gitStatus: "ready", localPath: "/a/b/wt/", branchName: "main" }, label: "wt · main" }],
  ["handles Windows backslash separators", { input: { gitStatus: "ready", localPath: "C:\\Users\\x\\repo\\wt", branchName: "main" }, label: "wt · main" }],
  ["falls back to branch-only when localPath is empty string", { input: { gitStatus: "ready", localPath: "", branchName: "main" }, label: "main" }],
]

const withHomeDir: LabelCase[] = [
  ["collapses homeDir prefix to ~ and shows full relative path", { input: { gitStatus: "ready", localPath: "/Users/x/repo/kanna/.worktrees/feat", branchName: "feat/x", homeDir: "/Users/x" }, label: "~/repo/kanna/.worktrees/feat · feat/x" }],
  ["shows ~ alone when localPath equals homeDir", { input: { gitStatus: "ready", localPath: "/Users/x", branchName: "main", homeDir: "/Users/x" }, label: "~ · main" }],
  ["tolerates trailing slash on homeDir", { input: { gitStatus: "ready", localPath: "/Users/x/repo/wt", branchName: "main", homeDir: "/Users/x/" }, label: "~/repo/wt · main" }],
  ["shows full absolute path when localPath is not under homeDir", { input: { gitStatus: "ready", localPath: "/var/data/wt", branchName: "main", homeDir: "/Users/x" }, label: "/var/data/wt · main" }],
  ["does not false-match a sibling dir sharing the home prefix", { input: { gitStatus: "ready", localPath: "/Users/xavier/repo/wt", branchName: "main", homeDir: "/Users/x" }, label: "/Users/xavier/repo/wt · main" }],
]

describe("branchLabel", () => {
  test("returns null when gitStatus is unknown", () => {
    expect(branchLabel({ gitStatus: "unknown", localPath: "/foo/bar", branchName: "main" }))
      .toBeNull()
  })

  test.each(withoutHomeDir)("%s", (_title, { input, label }) => {
    expect(branchLabel(input)).toBe(label)
  })

  describe("with homeDir", () => {
    test.each(withHomeDir)("%s", (_title, { input, label }) => {
      expect(branchLabel(input)).toBe(label)
    })
  })
})

describe("checkoutLabel", () => {
  test("names the branch alone, without the checkout path", () => {
    expect(checkoutLabel({ gitStatus: "ready", branchName: "feat/x" })).toBe("feat/x")
  })

  test("names a detached checkout", () => {
    expect(checkoutLabel({ gitStatus: "ready" })).toBe("Detached HEAD")
  })

  test("offers the Git setup when there is no repository", () => {
    expect(checkoutLabel({ hasGitRepo: false, branchName: "main" })).toBe("Set up Git")
  })

  test("is null until the Git status is known", () => {
    expect(checkoutLabel({ branchName: "main" })).toBeNull()
  })
})
