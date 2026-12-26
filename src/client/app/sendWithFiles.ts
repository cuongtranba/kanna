import { deleteUploadedAttachment } from "#client/components/chat-ui/useComposerUploads.ts"
import { MAX_CONCURRENT_UPLOADS } from "#client/lib/composerLimits.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { uploadFile } from "#client/lib/uploadFile.adapter.ts"
import type { CommandPort } from "#client/ports/commandPort.ts"
import { toWireAttachment } from "#client/stores/chatTabScopedStore.ts"
import { isCommandOutcomeUnknown, toError } from "#shared/errors.ts"
import type { ChatAttachment, UploadedAttachment } from "#shared/types.ts"

export interface FileUploadPorts {
  commands: CommandPort
  upload?: typeof uploadFile
}

interface MessageFiles {
  projectId: string
  files: readonly File[]
}

async function uploadAll({ projectId, files }: MessageFiles, upload: typeof uploadFile, uploaded: Map<File, UploadedAttachment>): Promise<void> {
  const waiting = [...files]
  const failures: string[] = []
  const work = async () => {
    for (let file = waiting.shift(); file !== undefined; file = waiting.shift()) {
      try {
        const { attachments } = await upload({ projectId, file, onProgress: () => {} }).promise
        const [attachment] = attachments
        if (attachment === undefined) throw new Error("the server returned no file")
        uploaded.set(file, attachment)
      } catch (failure) {
        failures.push(`${file.name}: ${toError(failure).message}`)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT_UPLOADS, files.length) }, work))
  if (failures.length > 0) throw new Error(`Could not upload ${failures.join(", ")}`)
}

export async function sendWithFiles<T>(
  message: MessageFiles,
  send: (attachments: ChatAttachment[]) => Promise<T>,
  { commands, upload = uploadFile }: FileUploadPorts,
): Promise<T> {
  const uploaded = new Map<File, UploadedAttachment>()
  try {
    await uploadAll(message, upload, uploaded)
    return await send(message.files.flatMap((file) => uploaded.get(file) ?? []).map(toWireAttachment))
  } catch (failure) {
    if (!isCommandOutcomeUnknown(toError(failure))) {
      for (const attachment of uploaded.values()) runDetached("unsent upload cleanup", deleteUploadedAttachment(attachment, commands))
    }
    throw failure
  }
}
