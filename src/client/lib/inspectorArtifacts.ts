import type { ChatAttachment, HydratedTranscriptMessage } from "#shared/types.ts"
import { parseJsonObject } from "#shared/json.ts"
import { KANNA_UI_FENCE_LANGUAGE } from "#shared/genui/fences.ts"
import { stripWorkspacePath } from "#client/lib/pathUtils.ts"

export type InspectorArtifactKind = "attachment" | "diagram" | "view" | "file" | "code"

export interface InspectorArtifact {
  readonly id: string
  readonly messageId: string
  readonly kind: InspectorArtifactKind
  readonly label: string
  readonly filePath: string | null
  readonly writtenContent: string | null
  readonly attachment: ChatAttachment | null
}

type FoundArtifact = Omit<InspectorArtifact, "id" | "messageId">

const FENCE = /```([\w-]*)[^\n]*\n([\s\S]*?)```/g

function viewLabel(body: string): string {
  const spec = parseJsonObject(body)
  if (spec === null) return "Generated view that could not be read"
  return typeof spec.title === "string" && spec.title.trim() !== "" ? spec.title : "Generated view"
}

function rendered(kind: InspectorArtifactKind, label: string): FoundArtifact {
  return { kind, label, filePath: null, writtenContent: null, attachment: null }
}

function fencedArtifacts(text: string): FoundArtifact[] {
  const found: FoundArtifact[] = []
  for (const match of text.matchAll(FENCE)) {
    const language = match[1] ?? ""
    const body = match[2] ?? ""
    if (language === "mermaid") found.push(rendered("diagram", "Diagram (mermaid)"))
    else if (language === KANNA_UI_FENCE_LANGUAGE) found.push(rendered("view", viewLabel(body)))
    else found.push(rendered("code", language === "" ? "Code" : `Code (${language})`))
  }
  return found
}

function artifactsOf(message: HydratedTranscriptMessage, localPath: string | null): FoundArtifact[] {
  if (message.kind === "user_prompt") return (message.attachments ?? []).map((attachment) => ({ kind: "attachment", label: attachment.displayName, filePath: null, writtenContent: null, attachment }))
  if (message.kind === "assistant_text") return fencedArtifacts(message.text)
  if (message.kind === "tool" && message.toolKind === "write_file") return [{ kind: "file", label: stripWorkspacePath(message.input.filePath, localPath), filePath: message.input.filePath, writtenContent: message.input.content, attachment: null }]
  return []
}

export function indexArtifacts(messages: readonly HydratedTranscriptMessage[], localPath: string | null): InspectorArtifact[] {
  return messages.flatMap((message) => message.hidden
    ? []
    : artifactsOf(message, localPath).map((artifact, index) => ({ ...artifact, id: `${message.id}:${index}`, messageId: message.id })))
}
