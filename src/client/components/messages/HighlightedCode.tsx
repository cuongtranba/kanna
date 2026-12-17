import { withScopedStore } from "#client/lib/createScopedStore.tsx"
import { ShikiHtmlStore } from "#client/components/messages/useShikiHtml.store.ts"
import { resolveShikiLang, stripShikiWrappers, useShikiHtml } from "#client/components/messages/useShikiHtml.ts"

function HighlightedCodeInner({ source, lang }: { source: string; lang: string }) {
  const resolvedLang = resolveShikiLang(lang)
  const html = useShikiHtml(source, resolvedLang)
  const fallbackLang = resolvedLang ?? lang.toLowerCase()

  if (html !== null) {
    return (
      <code
        className={`block text-xs whitespace-pre language-${fallbackLang} shiki-highlighted`}
        dangerouslySetInnerHTML={{ __html: stripShikiWrappers(html) }}
      />
    )
  }
  return <code className={`block text-xs whitespace-pre language-${fallbackLang}`}>{source}</code>
}

export const HighlightedCode = withScopedStore(ShikiHtmlStore, HighlightedCodeInner)
