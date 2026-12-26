import { useCallback, useEffect } from "react"
import { useOptionalResolvedTheme } from "#client/hooks/useTheme.tsx"
import { log } from "#shared/log.ts"
import { sharedCodeHighlighter, type CodeHighlighter } from "#client/lib/codeHighlighter.ts"
import { highlightSource, type HighlightInput } from "#client/lib/highlightSource.ts"
import { useRenderingFlag } from "#client/stores/appSettingsStore.ts"
import { ShikiHtmlStore } from "#client/components/messages/useShikiHtml.store.ts"

const SHIKI_SIZE_CEILING = 200 * 1024

const LANG_MAP: Record<string, string> = {
  ts: "typescript",
  typescript: "typescript",
  tsx: "tsx",
  js: "javascript",
  javascript: "javascript",
  jsx: "jsx",
  py: "python",
  python: "python",
  go: "go",
  golang: "go",
  rs: "rust",
  rust: "rust",
  java: "java",
  rb: "ruby",
  ruby: "ruby",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  shell: "bash",
  yml: "yaml",
  yaml: "yaml",
  css: "css",
  scss: "scss",
  html: "html",
  xml: "xml",
  json: "json",
  json5: "json5",
  md: "markdown",
  markdown: "markdown",
  sql: "sql",
  cpp: "cpp",
  "c++": "cpp",
  c: "c",
  h: "c",
  swift: "swift",
  kt: "kotlin",
  kotlin: "kotlin",
  php: "php",
  toml: "toml",
  dockerfile: "dockerfile",
  diff: "diff",
  patch: "diff",
  vue: "vue",
  svelte: "svelte",
}

export function resolveShikiLang(alias: string): string | null {
  return LANG_MAP[alias.toLowerCase()] ?? null
}

export function shikiLangOfFileName(fileName: string): string | null {
  const dot = fileName.lastIndexOf(".")
  return resolveShikiLang(dot < 0 ? fileName : fileName.slice(dot + 1))
}

const PRE_OPEN = /^<pre[^>]*>/
const PRE_CLOSE = /<\/pre>\s*$/
const CODE_OPEN = /^<code[^>]*>/
const CODE_CLOSE = /<\/code>\s*$/

export function stripShikiWrappers(html: string): string {
  return html
    .replace(PRE_OPEN, "")
    .replace(PRE_CLOSE, "")
    .replace(CODE_OPEN, "")
    .replace(CODE_CLOSE, "")
}

export interface ShikiHtml {
  html: string
  plainTail: string
}

export function useShikiHtml(source: string, lang: string | null, highlighter: CodeHighlighter = sharedCodeHighlighter): ShikiHtml | null {
  const theme = useOptionalResolvedTheme() === "dark" ? "github-dark" : "github-light"
  const isInWorker = useRenderingFlag("highlightInWorker")
  const shouldHighlight = lang !== null && source.length <= SHIKI_SIZE_CEILING
  const highlighted = ShikiHtmlStore.useScopedStore((s) => s.highlighted)
  const patch = ShikiHtmlStore.useScopedStore((s) => s.patch)
  const deliver = useCallback((input: HighlightInput, html: string) => patch({ highlighted: { ...input, html } }), [patch])

  useEffect(() => () => highlighter.release(deliver), [highlighter, deliver])

  useEffect(() => {
    if (!shouldHighlight || lang === null) return
    if (isInWorker) {
      highlighter.highlight({ source, lang, theme }, deliver)
      return
    }
    let cancelled = false
    highlightSource({ source, lang, theme })
      .then((html) => {
        if (!cancelled) deliver({ source, lang, theme }, html)
      })
      .catch(() => {
        log.warn("[transcript] Shiki unavailable; falling back to plain code")
      })
    return () => {
      cancelled = true
    }
  }, [shouldHighlight, isInWorker, highlighter, source, lang, theme, deliver])

  if (highlighted === null || highlighted.theme !== theme || highlighted.lang !== lang) return null
  if (highlighted.source === source) return { html: highlighted.html, plainTail: "" }
  if (!isInWorker || !shouldHighlight || !source.startsWith(highlighted.source)) return null
  return { html: highlighted.html, plainTail: source.slice(highlighted.source.length) }
}
