import { describe, expect, test } from "vite-plus/test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { RightSidebar, canIgnoreDiffFile, canIgnoreDiffFolder, shouldLoadDiffPatchNow } from "#client/components/chat-ui/RightSidebar.tsx"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"

const unusedAsyncHandler = async (): Promise<never> => {
  throw new Error("handler not exercised in static-markup test")
}

describe("RightSidebar", () => {
  test("loads missing patches for expanded rows", () => {
    expect(shouldLoadDiffPatchNow({
      isCollapsed: false,
      hasPreviewAttachment: false,
      patch: undefined,
      patchError: undefined,
      isPatchLoading: false,
    })).toBe(true)
  })

  test("does not load patches for collapsed rows", () => {
    expect(shouldLoadDiffPatchNow({
      isCollapsed: true,
      hasPreviewAttachment: false,
      patch: undefined,
      patchError: undefined,
      isPatchLoading: false,
    })).toBe(false)
  })

  test("does not load patches for preview attachments", () => {
    expect(shouldLoadDiffPatchNow({
      isCollapsed: false,
      hasPreviewAttachment: true,
      patch: undefined,
      patchError: undefined,
      isPatchLoading: false,
    })).toBe(false)
  })

  test("does not load patches when patch content, loading state, or errors already exist", () => {
    expect(shouldLoadDiffPatchNow({
      isCollapsed: false,
      hasPreviewAttachment: false,
      patch: "diff --git a/app.ts b/app.ts",
      patchError: undefined,
      isPatchLoading: false,
    })).toBe(false)

    expect(shouldLoadDiffPatchNow({
      isCollapsed: false,
      hasPreviewAttachment: false,
      patch: undefined,
      patchError: "Failed to load patch",
      isPatchLoading: false,
    })).toBe(false)

    expect(shouldLoadDiffPatchNow({
      isCollapsed: false,
      hasPreviewAttachment: false,
      patch: undefined,
      patchError: undefined,
      isPatchLoading: true,
    })).toBe(false)
  })

  test("defaults to history when there are no changes", () => {
    const markup = renderToStaticMarkup(createElement(
      TooltipProvider,
      null,
      createElement(RightSidebar, {
        projectId: "project-1",
        checkout: { ownerKey: "project-1", repoLabel: "project", worktreeName: null, path: "/tmp/project" },
        diffs: {
          status: "ready",
          branchName: "main",
          defaultBranchName: "main",
          files: [],
          branchHistory: {
            entries: [{
              sha: "abc123",
              summary: "Initial commit",
              description: "Set up the project",
              authorName: "Kanna",
              authoredAt: new Date(Date.now() - 60_000).toISOString(),
              tags: ["v1.0.0"],
              githubUrl: "https://github.com/acme/repo/commit/abc123",
            }],
          },
        },
        editorLabel: "Cursor",
        diffRenderMode: "unified",
        wrapLines: false,
        fileActions: {
          onOpenFile: async () => {},
          onOpenInFinder: async () => {},
          onDiscardFile: async () => {},
          onIgnoreFile: async () => {},
          onIgnoreFolder: async () => {},
          onCopyFilePath: async () => {},
          onCopyRelativePath: async () => {},
        },
        onLoadPatch: async () => "",
        onListBranches: async () => ({ recent: [], local: [], remote: [], pullRequests: [], pullRequestsStatus: "unavailable" as const }),
        onCheckoutBranch: async () => {},
        onCreateBranch: async () => {},
        onGenerateCommitMessage: async () => ({ subject: "", body: "" }),
        onPreviewMergeBranch: unusedAsyncHandler,
        onMergeBranch: unusedAsyncHandler,
        onInitializeGit: unusedAsyncHandler,
        onGetGitHubPublishInfo: unusedAsyncHandler,
        onCheckGitHubRepoAvailability: unusedAsyncHandler,
        onSetupGitHub: unusedAsyncHandler,
        onCommit: async () => null,
        onSyncWithRemote: async () => null,
        onDiffRenderModeChange: () => {},
        onWrapLinesChange: () => {},
      })
    ))

    expect(markup).toContain("History")
    expect(markup).toContain("Initial commit")
    expect(markup).toContain("main")
    expect(markup).not.toContain("No file changes.")
  })

  test("defaults to changes when there are file changes", () => {
    const markup = renderToStaticMarkup(createElement(
      TooltipProvider,
      null,
      createElement(RightSidebar, {
        projectId: "project-1",
        checkout: { ownerKey: "project-1", repoLabel: "project", worktreeName: null, path: "/tmp/project" },
        diffs: {
          status: "ready",
          branchName: "main",
          defaultBranchName: "main",
          behindCount: 3,
          hasOriginRemote: true,
          hasUpstream: true,
          originRepoSlug: "acme/repo",
          files: [{
            path: "src/app.ts",
            changeType: "modified",
            isUntracked: false,
            additions: 1,
            deletions: 1,
            patchDigest: "digest-1",
          }],
          branchHistory: { entries: [] },
        },
        editorLabel: "Cursor",
        diffRenderMode: "unified",
        wrapLines: false,
        fileActions: {
          onOpenFile: async () => {},
          onOpenInFinder: async () => {},
          onDiscardFile: async () => {},
          onIgnoreFile: async () => {},
          onIgnoreFolder: async () => {},
          onCopyFilePath: async () => {},
          onCopyRelativePath: async () => {},
        },
        onLoadPatch: async () => "",
        onListBranches: async () => ({ recent: [], local: [], remote: [], pullRequests: [], pullRequestsStatus: "unavailable" as const }),
        onCheckoutBranch: async () => {},
        onCreateBranch: async () => {},
        onGenerateCommitMessage: async () => ({ subject: "", body: "" }),
        onPreviewMergeBranch: unusedAsyncHandler,
        onMergeBranch: unusedAsyncHandler,
        onInitializeGit: unusedAsyncHandler,
        onGetGitHubPublishInfo: unusedAsyncHandler,
        onCheckGitHubRepoAvailability: unusedAsyncHandler,
        onSetupGitHub: unusedAsyncHandler,
        onCommit: async () => null,
        onSyncWithRemote: async () => null,
        onDiffRenderModeChange: () => {},
        onWrapLinesChange: () => {},
      })
    ))

    expect(markup).toContain("Commit message (override)")
    expect(markup).not.toContain("No file changes.")
    expect(markup).toContain("open branch switcher")
    expect(markup).toContain("Pull")
    expect(markup).toContain("3")
    expect(markup).not.toContain("Publish Branch")
  })

  function sidebarHeader(diffs: Parameters<typeof RightSidebar>[0]["diffs"]): string {
    return renderToStaticMarkup(createElement(
      TooltipProvider,
      null,
      createElement(RightSidebar, {
        projectId: "project-1",
        checkout: { ownerKey: "project-1", repoLabel: "project", worktreeName: null, path: "/tmp/project" },
        diffs,
        editorLabel: "Cursor",
        diffRenderMode: "unified",
        wrapLines: false,
        fileActions: {
          onOpenFile: async () => {},
          onOpenInFinder: async () => {},
          onDiscardFile: async () => {},
          onIgnoreFile: async () => {},
          onIgnoreFolder: async () => {},
          onCopyFilePath: async () => {},
          onCopyRelativePath: async () => {},
        },
        onLoadPatch: async () => "",
        onListBranches: async () => ({ recent: [], local: [], remote: [], pullRequests: [], pullRequestsStatus: "unavailable" as const }),
        onCheckoutBranch: async () => {},
        onCreateBranch: async () => {},
        onGenerateCommitMessage: async () => ({ subject: "", body: "" }),
        onPreviewMergeBranch: unusedAsyncHandler,
        onMergeBranch: unusedAsyncHandler,
        onInitializeGit: unusedAsyncHandler,
        onGetGitHubPublishInfo: unusedAsyncHandler,
        onCheckGitHubRepoAvailability: unusedAsyncHandler,
        onSetupGitHub: unusedAsyncHandler,
        onCommit: async () => null,
        onSyncWithRemote: async () => null,
        onDiffRenderModeChange: () => {},
        onWrapLinesChange: () => {},
      })
    ))
  }

  test("a folder that is not a git repository says so and offers Init Git, never a detached HEAD or a branch switcher", () => {
    const markup = sidebarHeader({ status: "no_repo", files: [], branchHistory: { entries: [] } })
    expect(markup).toContain("Not a git repository")
    expect(markup).toContain("Init Git")
    expect(markup).not.toContain("Detached HEAD")
    expect(markup).not.toContain("open branch switcher")
  })

  test("a repository with no branch checked out reads Detached HEAD, and the switcher's name starts with that text", () => {
    const markup = sidebarHeader({ status: "ready", files: [], branchHistory: { entries: [] } })
    expect(markup).toContain('aria-label="Detached HEAD, open branch switcher"')
    expect(markup).not.toContain("Not a git repository")
    expect(markup).not.toContain("Init Git")
  })

  test("a repository on a branch names that branch in the switcher", () => {
    const markup = sidebarHeader({ status: "ready", branchName: "feature/rail", files: [], branchHistory: { entries: [] } })
    expect(markup).toContain('aria-label="feature/rail, open branch switcher"')
    expect(markup).not.toContain("Detached HEAD")
  })

  test("before git status arrives the header claims neither a branch nor a detached HEAD", () => {
    const markup = sidebarHeader({ status: "unknown", files: [], branchHistory: { entries: [] } })
    expect(markup).toContain("Checking repository…")
    expect(markup).not.toContain("Detached HEAD")
    expect(markup).not.toContain("Init Git")
  })

  test("shows push to github for an unpublished local branch without a remote", () => {
    const markup = renderToStaticMarkup(createElement(
      TooltipProvider,
      null,
      createElement(RightSidebar, {
        projectId: "project-1",
        checkout: { ownerKey: "project-1", repoLabel: "project", worktreeName: null, path: "/tmp/project" },
        diffs: {
          status: "ready",
          branchName: "feature/local-only",
          defaultBranchName: "main",
          hasUpstream: false,
          files: [],
          branchHistory: { entries: [] },
        },
        editorLabel: "Cursor",
        diffRenderMode: "unified",
        wrapLines: false,
        fileActions: {
          onOpenFile: async () => {},
          onOpenInFinder: async () => {},
          onDiscardFile: async () => {},
          onIgnoreFile: async () => {},
          onIgnoreFolder: async () => {},
          onCopyFilePath: async () => {},
          onCopyRelativePath: async () => {},
        },
        onLoadPatch: async () => "",
        onListBranches: async () => ({ recent: [], local: [], remote: [], pullRequests: [], pullRequestsStatus: "unavailable" as const }),
        onCheckoutBranch: async () => {},
        onCreateBranch: async () => {},
        onGenerateCommitMessage: async () => ({ subject: "", body: "" }),
        onPreviewMergeBranch: unusedAsyncHandler,
        onMergeBranch: unusedAsyncHandler,
        onInitializeGit: unusedAsyncHandler,
        onGetGitHubPublishInfo: unusedAsyncHandler,
        onCheckGitHubRepoAvailability: unusedAsyncHandler,
        onSetupGitHub: unusedAsyncHandler,
        onCommit: async () => null,
        onSyncWithRemote: async () => null,
        onDiffRenderModeChange: () => {},
        onWrapLinesChange: () => {},
      })
    ))

    expect(markup).toContain("Push to GitHub")
    expect(markup).not.toContain("PR")
  })

  test("shows open pr for a published non-default branch", () => {
    const markup = renderToStaticMarkup(createElement(
      TooltipProvider,
      null,
      createElement(RightSidebar, {
        projectId: "project-1",
        checkout: { ownerKey: "project-1", repoLabel: "project", worktreeName: null, path: "/tmp/project" },
        diffs: {
          status: "ready",
          branchName: "feature/branch-switcher",
          defaultBranchName: "main",
          hasOriginRemote: true,
          hasUpstream: true,
          originRepoSlug: "acme/repo",
          files: [],
          branchHistory: { entries: [] },
        },
        editorLabel: "Cursor",
        diffRenderMode: "unified",
        wrapLines: false,
        fileActions: {
          onOpenFile: async () => {},
          onOpenInFinder: async () => {},
          onDiscardFile: async () => {},
          onIgnoreFile: async () => {},
          onIgnoreFolder: async () => {},
          onCopyFilePath: async () => {},
          onCopyRelativePath: async () => {},
        },
        onLoadPatch: async () => "",
        onListBranches: async () => ({ recent: [], local: [], remote: [], pullRequests: [], pullRequestsStatus: "unavailable" as const }),
        onCheckoutBranch: async () => {},
        onCreateBranch: async () => {},
        onGenerateCommitMessage: async () => ({ subject: "", body: "" }),
        onPreviewMergeBranch: unusedAsyncHandler,
        onMergeBranch: unusedAsyncHandler,
        onInitializeGit: unusedAsyncHandler,
        onGetGitHubPublishInfo: unusedAsyncHandler,
        onCheckGitHubRepoAvailability: unusedAsyncHandler,
        onSetupGitHub: unusedAsyncHandler,
        onCommit: async () => null,
        onSyncWithRemote: async () => null,
        onDiffRenderModeChange: () => {},
        onWrapLinesChange: () => {},
      })
    ))

    expect(markup).toContain("Fetch")
    expect(markup).toContain("PR")
  })

  test("ignores only untracked files", () => {
    expect(canIgnoreDiffFile({
      path: "tmp.log",
      changeType: "added",
      isUntracked: true,
      additions: 0,
      deletions: 0,
      patchDigest: "digest-2",
    })).toBe(true)

    expect(canIgnoreDiffFile({
      path: "src/app.ts",
      changeType: "modified",
      isUntracked: false,
      additions: 0,
      deletions: 0,
      patchDigest: "digest-3",
    })).toBe(false)
  })

  test("ignores folders only for untracked files with a parent directory", () => {
    expect(canIgnoreDiffFolder({
      path: "tmp/cache/output.log",
      changeType: "added",
      isUntracked: true,
      additions: 0,
      deletions: 0,
      patchDigest: "digest-4",
    })).toBe(true)

    expect(canIgnoreDiffFolder({
      path: "scratch.log",
      changeType: "added",
      isUntracked: true,
      additions: 0,
      deletions: 0,
      patchDigest: "digest-5",
    })).toBe(false)

    expect(canIgnoreDiffFolder({
      path: "src/app.ts",
      changeType: "modified",
      isUntracked: false,
      additions: 0,
      deletions: 0,
      patchDigest: "digest-6",
    })).toBe(false)
  })
})
