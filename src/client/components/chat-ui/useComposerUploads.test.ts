import { describe, expect, test } from "vite-plus/test"
import type { UploadedAttachment } from "#shared/types.ts"
import { makeFakeCommandPort } from "#client/adapters/testing/makeFakePorts.ts"
import { deleteUploadedAttachment, willExceedAttachmentLimit } from "#client/components/chat-ui/useComposerUploads.ts"

function uploadedAttachment(storedName: string, reused?: boolean): UploadedAttachment {
  return {
    id: storedName,
    kind: "file",
    displayName: storedName,
    absolutePath: `/project/.kanna/uploads/${storedName}`,
    relativePath: `./.kanna/uploads/${storedName}`,
    contentUrl: `/api/projects/p1/uploads/${storedName}/content`,
    mimeType: "text/plain",
    size: 4,
    ...(reused ? { reused } : {}),
  }
}

describe("deleteUploadedAttachment", () => {
  test("deletes a freshly stored upload the composer drops", async () => {
    const commands = makeFakeCommandPort(() => ({ deleted: true }))

    await deleteUploadedAttachment(uploadedAttachment("fresh.txt"), commands)

    expect(commands.calls).toEqual([{ type: "upload.delete", projectId: "p1", storedName: "fresh.txt" }])
  })

  test("never deletes a reused upload, which an earlier message may still reference", async () => {
    const commands = makeFakeCommandPort(() => ({ deleted: true }))

    await deleteUploadedAttachment(uploadedAttachment("shared.txt", true), commands)

    expect(commands.calls).toEqual([])
  })
})


describe("willExceedAttachmentLimit", () => {
  test("rejects a batch that would push the composer above the total attachment limit", () => {
    expect(
      willExceedAttachmentLimit({
        currentAttachmentCount: 45,
        queuedAttachmentCount: 3,
        incomingAttachmentCount: 3,
      }),
    ).toBe(true)
  })

  test("allows a batch that exactly reaches the total attachment limit", () => {
    expect(
      willExceedAttachmentLimit({
        currentAttachmentCount: 45,
        queuedAttachmentCount: 3,
        incomingAttachmentCount: 2,
      }),
    ).toBe(false)
  })
})
