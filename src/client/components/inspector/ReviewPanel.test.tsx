import { afterEach, expect, test } from "vite-plus/test"
import { act } from "react"
import "#client/lib/testing/setupHappyDom.ts"
import type { HydratedToolCall } from "#shared/types.ts"
import { makeFakeHttpPort } from "#client/adapters/testing/makeFakePorts.ts"
import { buttonNamed, clickOn, mountView, type MountedView } from "#client/lib/testing/mountView.tsx"
import { waitFor } from "#client/lib/testing/waitFor.ts"
import { ToolCallMessage } from "#client/components/messages/ToolCallMessage.tsx"
import { ReviewPanel } from "#client/components/inspector/ReviewPanel.tsx"
import { editReviewsOfFile, InspectorReviewProvider, reviewOfArtifact, reviewOfLocalFile, type InspectorReview } from "#client/components/inspector/reviewTarget.tsx"
import { indexArtifacts } from "#client/lib/inspectorArtifacts.ts"
import { __seedTextBodyCacheForTests } from "#client/components/messages/file-preview/bodies/textLoader.ts"

const CLOUD_PATH = "/home/user/ops/design/characters.jpg"

function readOf(result: Extract<HydratedToolCall, { toolKind: "read_file" }>["result"]): HydratedToolCall {
  return {
    kind: "tool",
    toolKind: "read_file",
    toolName: "Read",
    toolId: "t-read-cloud",
    input: { filePath: CLOUD_PATH },
    result,
    id: "msg-read-cloud",
    timestamp: "2026-01-01T00:00:00.000Z",
  }
}

let views: MountedView[] = []

afterEach(() => {
  for (const view of views) view.unmount()
  views = []
})

async function reviewFromTranscript(message: HydratedToolCall, fileName = "characters.jpg"): Promise<InspectorReview> {
  const reviewed: InspectorReview[] = []
  const transcript = await mountView(
    <InspectorReviewProvider onReview={(review) => reviewed.push(review)}>
      <ToolCallMessage message={message} localPath="/home/user/ops" />
    </InspectorReviewProvider>,
  )
  views.push(transcript)
  await clickOn(buttonNamed(transcript.container, `Review ${fileName}`))
  const [review] = reviewed
  if (review === undefined) throw new Error("the file name opened no review")
  return review
}

async function openMissingFile(review: InspectorReview, inCloud: boolean): Promise<HTMLElement> {
  const http = makeFakeHttpPort()
  http.routes.push({ method: "HEAD", url: "/api/local-file", response: { ok: false, status: 404, body: null } })
  const panel = await mountView(
    <ReviewPanel
      review={review}
      edits={[]}
      onReview={() => {}}
      viewer={null}
      inCloud={inCloud}
      backLabel="Back to Overview"
      onBack={() => {}}
      onOpenInEditor={async () => {}}
      onCopyPath={async () => {}}
      http={http}
    />,
  )
  views.push(panel)
  await act(async () => {
    await waitFor(() => panel.container.querySelector('[role="status"][aria-busy]') === null, 2000, "the file probe to settle")
  })
  return panel.container
}

function buttonLabels(container: HTMLElement): string[] {
  return [...container.querySelectorAll("button")].map((button) => button.textContent?.trim() ?? "")
}

test("an image the agent read in Claude cloud is reviewed from the transcript's copy instead of being reported gone from disk", async () => {
  const review = await reviewFromTranscript(readOf({ content: "", blocks: [{ type: "image", data: "ZmFrZS1qcGVn", mimeType: "image/jpeg" }] }))
  const panel = await openMissingFile(review, true)
  expect(panel.querySelector("img")?.getAttribute("src")).toBe("data:image/jpeg;base64,ZmFrZS1qcGVn")
  expect(panel.querySelector('[role="status"]')?.textContent).toBe("Showing the copy saved in the transcript. This file is in the Claude cloud session, not on this machine.")
  expect(buttonLabels(panel)).toEqual(["Back to Overview", "Copy path", "Download"])
})

test("a cloud file the transcript holds no copy of says where it lives and offers neither the editor nor a download", async () => {
  const review = await reviewFromTranscript(readOf("# Characters\n"))
  const panel = await openMissingFile(review, true)
  expect(panel.querySelector('[role="status"]')?.textContent).toBe("This file is in the Claude cloud session, not on this machine.")
  expect(buttonLabels(panel)).toEqual(["Back to Overview", "Copy path"])
})

const REMOVED_WORKTREE_PATH = "/repo-wt/debt-insurance/docs/refactoring-debt.md"
const WRITTEN_TRACKER: HydratedToolCall = {
  kind: "tool",
  toolKind: "write_file",
  toolName: "Write",
  toolId: "t-write-tracker",
  input: { filePath: REMOVED_WORKTREE_PATH, content: "# Refactoring debt\n\nBatch 380 is recorded.\n" },
  id: "msg-write-tracker",
  timestamp: "2026-01-01T00:00:00.000Z",
}

async function previewText(panel: HTMLElement): Promise<string> {
  const preview = panel.querySelector('[aria-label="File preview"]')
  await act(async () => {
    await waitFor(() => preview?.textContent?.includes("Batch 380") === true, 2000, "the written content to show")
  })
  return preview?.textContent ?? ""
}

test("a written file whose worktree was removed opens from the Artifacts list with the content the transcript holds", async () => {
  const [artifact] = indexArtifacts([WRITTEN_TRACKER], "/repo")
  const review = artifact === undefined ? null : reviewOfArtifact(artifact)
  if (review === null) throw new Error("the written file is not listed as an artifact")
  const panel = await openMissingFile(review, false)
  expect(await previewText(panel)).toContain("Batch 380 is recorded.")
  expect(panel.querySelector('[role="status"]')?.textContent).toBe("Showing the copy saved in the transcript. This file is no longer on disk.")
  expect(buttonLabels(panel)).toEqual(["Back to Overview", "Preview", "Source", "Copy path", "Download"])
})

test("a written file that is gone from disk opens from its transcript row with the content the transcript holds", async () => {
  const review = await reviewFromTranscript(WRITTEN_TRACKER, "refactoring-debt.md")
  const panel = await openMissingFile(review, false)
  expect(await previewText(panel)).toContain("Batch 380 is recorded.")
})

async function openFileOnDisk(path: string, mimeType: string, content: string): Promise<HTMLElement> {
  return openReviewOnDisk(reviewOfLocalFile(path), [], () => {}, mimeType, content)
}

async function openReviewOnDisk(review: InspectorReview, edits: readonly InspectorReview[], onReview: (review: InspectorReview) => void, mimeType: string, content: string): Promise<HTMLElement> {
  const size = content.length
  __seedTextBodyCacheForTests({ ...review.source, mimeType, size }, { status: "ready", content, truncated: false })
  const http = makeFakeHttpPort()
  http.routes.push({ method: "HEAD", url: "/api/local-file", response: { ok: true, status: 200, body: null, headers: { "content-type": mimeType, "content-length": String(size) } } })
  const panel = await mountView(
    <ReviewPanel
      review={review}
      edits={edits}
      onReview={onReview}
      viewer={null}
      inCloud={false}
      backLabel="Back to Artifacts"
      onBack={() => {}}
      onOpenInEditor={async () => {}}
      onCopyPath={async () => {}}
      http={http}
    />,
  )
  views.push(panel)
  await act(async () => {
    await waitFor(() => panel.container.querySelector('[role="status"][aria-busy]') === null, 2000, "the file probe to settle")
  })
  return panel.container
}

test("an HTML mockup opens as the rendered page and switches to its source and back", async () => {
  const panel = await openFileOnDisk("/repo/.impeccable/mockups/chat-header/index.html", "text/html", "<h1>The chat header, cleaned up</h1>")
  expect(panel.querySelector("iframe")?.getAttribute("srcdoc")).toBe("<h1>The chat header, cleaned up</h1>")
  expect(buttonNamed(panel, "Preview").getAttribute("aria-pressed")).toBe("true")

  await clickOn(buttonNamed(panel, "Source"))
  expect(panel.querySelector("iframe")).toBeNull()
  expect(panel.querySelector('[aria-label="File preview"]')?.textContent).toContain("<h1>The chat header, cleaned up</h1>")

  await clickOn(buttonNamed(panel, "Preview"))
  expect(panel.querySelector("iframe")).not.toBeNull()
})

test("a file with only one way to show it offers no view switch", async () => {
  const panel = await openFileOnDisk("/repo/src/rail.ts", "text/plain", "export const rail = 1")
  expect(buttonLabels(panel)).toEqual(["Back to Artifacts", "Open in editor", "Copy path", "Download"])
})

const GO_PATH = "/repo/convert.go"
const GO_FILE = ["func price(src *Price) *Price {", "\tif src == nil {", "\t\treturn nil", "\t}", "\treturn convert(src)", "}", ""].join("\n")

function editOf(id: string, oldString: string, newString: string): HydratedToolCall {
  return {
    kind: "tool",
    toolKind: "edit_file",
    toolName: "Edit",
    toolId: `t-${id}`,
    input: { filePath: GO_PATH, oldString, newString },
    id,
    timestamp: "2026-01-01T00:00:00.000Z",
  }
}

const REMOVED_GUARD = editOf("msg-edit-1", "\tif src == nil {\n\t\treturn nil\n\t}\n\treturn convert(src)", "\treturn convert(src)")
const RESTORED_GUARD = editOf("msg-edit-2", "\treturn convert(src)", "\tif src == nil {\n\t\treturn nil\n\t}\n\treturn convert(src)")

function editLines(panel: HTMLElement): string[] {
  return [...panel.querySelectorAll("[data-edit-line]")].map((line) => `${line.getAttribute("data-edit-line")}|${line.textContent}`)
}

test("an edited file opens as the whole file with the edit's lines marked, and switches to the edit alone", async () => {
  const edits = editReviewsOfFile([REMOVED_GUARD, RESTORED_GUARD], GO_PATH)
  const panel = await openReviewOnDisk(edits[1], edits, () => {}, "text/x-go", GO_FILE)

  expect(buttonNamed(panel, "Full file").getAttribute("aria-pressed")).toBe("true")
  expect(panel.querySelector('[aria-label="File preview"]')?.textContent).toContain("func price(src *Price) *Price {")
  expect(editLines(panel)).toEqual(["added|2+\tif src == nil {", "added|3+\t\treturn nil", "added|4+\t}", "context|5\treturn convert(src)"])
  expect(panel.querySelector("[data-edit-counts]")?.textContent).toBe("+3 −0")
  expect(panel.querySelector("[data-edit-position]")?.textContent).toBe("Edit 2 of 2")

  await clickOn(buttonNamed(panel, "This edit"))
  expect(panel.querySelector('[aria-label="File preview"]')?.textContent).not.toContain("func price")
  expect(editLines(panel)).toEqual(["added|+\tif src == nil {", "added|+\t\treturn nil", "added|+\t}", "context|\treturn convert(src)"])
})

test("stepping to an earlier edit of the same file asks to review that edit", async () => {
  const edits = editReviewsOfFile([REMOVED_GUARD, RESTORED_GUARD], GO_PATH)
  const asked: InspectorReview[] = []
  const panel = await openReviewOnDisk(edits[1], edits, (review) => asked.push(review), "text/x-go", GO_FILE)

  expect(buttonNamed(panel, "Later edit of this file").hasAttribute("disabled")).toBe(true)
  await clickOn(buttonNamed(panel, "Earlier edit of this file"))
  expect(asked.map((review) => review.messageId)).toEqual(["msg-edit-1"])
})

test("an edit the file no longer holds says so and still shows the file", async () => {
  const edits = editReviewsOfFile([REMOVED_GUARD], GO_PATH)
  const panel = await openReviewOnDisk(edits[0], edits, () => {}, "text/x-go", "package other\n")

  expect(panel.querySelector('[role="status"]')?.textContent).toContain("This edit is not in the file as it is now")
  expect(panel.querySelector("[data-edit-position]")).toBeNull()
  await clickOn(buttonNamed(panel, "This edit"))
  expect(editLines(panel)).toEqual(["removed|−\tif src == nil {", "removed|−\t\treturn nil", "removed|−\t}", "context|\treturn convert(src)"])
})
