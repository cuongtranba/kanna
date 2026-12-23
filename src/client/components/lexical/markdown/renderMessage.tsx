import { useMemo, type ReactNode } from "react"
import type { LexicalNode } from "lexical"
import { parseThinkingSegments } from "#client/lib/parseThinking.ts"
import { linkifyTextRefs } from "#client/lib/linkifyTextRefs.ts"
import { ThinkingBlock } from "#client/components/messages/ThinkingBlock.tsx"
import { LocalFileLinkCard } from "#client/components/messages/LocalFileLinkCard.tsx"
import { $isLocalFileLinkNode } from "#client/components/lexical/nodes/LocalFileLinkNode.tsx"
import { KANNA_MESSAGE_NODES } from "#client/components/lexical/nodes/index.ts"
import { KANNA_MESSAGE_TRANSFORMERS } from "#client/components/lexical/markdown/messageTransformers.ts"
import { MARKDOWN_CLASSES } from "#client/components/lexical/config.ts"
import {
  MARKDOWN_BASE_NODES,
  renderLexicalMarkdown,
  type CaretOptions,
  type MarkdownDialect,
} from "#client/components/lexical/markdown/lexicalToReact.tsx"

function renderMessageDecorator(node: LexicalNode): ReactNode | null {
  if (!$isLocalFileLinkNode(node)) return null
  const linkText = node.__line === undefined ? undefined : node.toHref()
  return <LocalFileLinkCard path={node.__path} linkText={linkText} />
}

const MESSAGE_MARKDOWN_DIALECT: MarkdownDialect = {
  namespace: "kanna-message-renderer",
  nodes: [...MARKDOWN_BASE_NODES, ...KANNA_MESSAGE_NODES],
  transformers: KANNA_MESSAGE_TRANSFORMERS,
  renderDecorator: renderMessageDecorator,
}

export function renderMarkdownBlocks(markdown: string): ReactNode {
  return <>{renderLexicalMarkdown(linkifyTextRefs(markdown), MESSAGE_MARKDOWN_DIALECT)}</>
}

export function renderMarkdownWithCaret(markdown: string, caret: CaretOptions): ReactNode {
  if (markdown.trim() === "") {
    return <p className={MARKDOWN_CLASSES.paragraph}>{caret.renderTail("")}</p>
  }
  return <>{renderLexicalMarkdown(linkifyTextRefs(markdown), MESSAGE_MARKDOWN_DIALECT, caret)}</>
}

export function renderMessageMarkdown(text: string): ReactNode {
  const segments = parseThinkingSegments(text)

  const nodes = segments.map((seg, i) => {
    if (seg.kind === "thinking") {
      return <ThinkingBlock key={`think-${i}`} content={seg.content} />
    }
    const rendered = renderMarkdownBlocks(seg.content)
    return <span key={`text-${i}`}>{rendered}</span>
  })

  return <>{nodes}</>
}

export function useRenderedMessage(text: string): ReactNode {
  return useMemo(() => renderMessageMarkdown(text), [text])
}
