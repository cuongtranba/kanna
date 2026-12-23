import type { Klass, LexicalNode } from "lexical"
import { MentionNode } from "#client/components/lexical/nodes/MentionNode.tsx"
import { SlashCommandNode } from "#client/components/lexical/nodes/SlashCommandNode.tsx"
import { AttachmentNode } from "#client/components/lexical/nodes/AttachmentNode.tsx"
import { MermaidNode } from "#client/components/lexical/nodes/MermaidNode.tsx"
import { LocalFileLinkNode } from "#client/components/lexical/nodes/LocalFileLinkNode.tsx"
import { KannaUiNode } from "#client/components/lexical/nodes/KannaUiNode.tsx"

export * from "#client/components/lexical/nodes/MentionNode.tsx"
export * from "#client/components/lexical/nodes/SlashCommandNode.tsx"
export * from "#client/components/lexical/nodes/AttachmentNode.tsx"
export * from "#client/components/lexical/nodes/MermaidNode.tsx"
export * from "#client/components/lexical/nodes/LocalFileLinkNode.tsx"
export * from "#client/components/lexical/nodes/KannaUiNode.tsx"

export const KANNA_COMPOSER_NODES: ReadonlyArray<Klass<LexicalNode>> = [
  MentionNode,
  SlashCommandNode,
  AttachmentNode,
]

export const KANNA_MESSAGE_NODES: ReadonlyArray<Klass<LexicalNode>> = [
  MermaidNode,
  KannaUiNode,
  LocalFileLinkNode,
]
