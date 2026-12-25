import { memo } from "react"
import { withScopedStore } from "#client/lib/createScopedStore.tsx"
import type { CodeHighlighter } from "#client/lib/codeHighlighter.ts"
import { useRenderingFlag } from "#client/stores/appSettingsStore.ts"
import { ShikiHtmlStore } from "#client/components/messages/useShikiHtml.store.ts"
import { resolveShikiLang, stripShikiWrappers, useShikiHtml } from "#client/components/messages/useShikiHtml.ts"

const SHIKI_LINE = /^<span class="line">([\s\S]*)<\/span>$/

const HighlightedLine = memo(({ html }: { html: string }) => (
  <span className="line" dangerouslySetInnerHTML={{ __html: SHIKI_LINE.exec(html)?.[1] ?? html }} />
))

function HighlightedLines({ html }: { html: string }) {
  return html.split("\n").flatMap((line, index) => {
    const highlighted = <HighlightedLine key={index} html={line} />
    return index === 0 ? [highlighted] : ["\n", highlighted]
  })
}

function HighlightedCodeInner({ source, lang, highlighter }: { source: string; lang: string; highlighter?: CodeHighlighter }) {
  const resolvedLang = resolveShikiLang(lang)
  const highlighted = useShikiHtml(source, resolvedLang, highlighter)
  const isGrownByLine = useRenderingFlag("highlightInWorker")
  const className = `block text-xs whitespace-pre language-${resolvedLang ?? lang.toLowerCase()}`

  if (highlighted === null) return <code className={className}>{source}</code>
  const html = stripShikiWrappers(highlighted.html)
  if (!isGrownByLine) return <code className={`${className} shiki-highlighted`} dangerouslySetInnerHTML={{ __html: html }} />
  return (
    <code className={`${className} shiki-highlighted`}>
      <HighlightedLines html={html} />
      {highlighted.plainTail}
    </code>
  )
}

export const HighlightedCode = withScopedStore(ShikiHtmlStore, HighlightedCodeInner)
