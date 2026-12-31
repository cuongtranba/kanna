import { afterEach, expect, test } from "vite-plus/test"
import { act } from "react"
import "#client/lib/testing/setupHappyDom.ts"
import type { HydratedToolCall } from "#shared/types.ts"
import { makeFakeHttpPort } from "#client/adapters/testing/makeFakePorts.ts"
import { buttonNamed, clickOn, mountView, type MountedView } from "#client/lib/testing/mountView.tsx"
import { waitFor } from "#client/lib/testing/waitFor.ts"
import { ToolCallMessage } from "#client/components/messages/ToolCallMessage.tsx"
import { ReviewPanel } from "#client/components/inspector/ReviewPanel.tsx"
import { InspectorReviewProvider, type InspectorReview } from "#client/components/inspector/reviewTarget.tsx"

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

async function reviewFromTranscript(message: HydratedToolCall): Promise<InspectorReview> {
  const reviewed: InspectorReview[] = []
  const transcript = await mountView(
    <InspectorReviewProvider onReview={(review) => reviewed.push(review)}>
      <ToolCallMessage message={message} localPath="/home/user/ops" />
    </InspectorReviewProvider>,
  )
  views.push(transcript)
  await clickOn(buttonNamed(transcript.container, "Review characters.jpg"))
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
