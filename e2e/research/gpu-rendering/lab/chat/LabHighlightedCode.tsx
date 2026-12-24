import { memo, useEffect, useId, useState } from "react"
import { HighlightedCode as ShippedHighlightedCode } from "#client/components/messages/HighlightedCode.tsx"
import { resolveShikiLang, stripShikiWrappers } from "#client/components/messages/useShikiHtml.ts"
import { useOptionalResolvedTheme } from "#client/hooks/useTheme.tsx"
import { createLatestWins } from "#e2e/research/gpu-rendering/core/latestWins.ts"
import { chatVariant } from "#e2e/research/gpu-rendering/lab/chat/variant.ts"
import type { HighlightInput } from "#e2e/research/gpu-rendering/lab/worker/protocol.ts"
import { createRenderWorker, type RenderWorker } from "#e2e/research/gpu-rendering/lab/worker/renderWorker.ts"

const SETTLE_MS = 250
const SHIPPED_SIZE_CEILING = 200 * 1024
const LINE = /^<span class="line">([\s\S]*)<\/span>$/

interface CodeProps {
  source: string
  lang: string
}

interface Highlighted {
  input: HighlightInput
  lines: string[]
}

type HighlightResult = Highlighted | "failed"

const listeners = new Map<string, (result: HighlightResult) => void>()
let worker: RenderWorker | null = null
let hasFailed = false
let startWorker: (() => Worker) | undefined

async function highlight(input: HighlightInput): Promise<string | null> {
  if (hasFailed) return null
  let used: RenderWorker | null = null
  try {
    used = worker ??= createRenderWorker(startWorker)
    return (await used.run("highlight", input)).output
  } catch {
    hasFailed ||= used === worker
    return null
  }
}

const highlighter = createLatestWins(highlight, (key, input, html) =>
  listeners.get(key)?.(html === null ? "failed" : { input, lines: stripShikiWrappers(html).split("\n") }),
)

export function startHighlighterWith(start: (() => Worker) | undefined): void {
  startWorker = start
}

export function disposeHighlighter(): void {
  worker?.dispose()
  worker = null
  hasFailed = false
}

function codeClass(lang: string): string {
  return `block text-xs whitespace-pre language-${resolveShikiLang(lang) ?? lang.toLowerCase()}`
}

function PlainCode({ source, lang }: CodeProps) {
  return <code className={codeClass(lang)}>{source}</code>
}

function DeferredCode({ source, lang }: CodeProps) {
  const [settled, setSettled] = useState(source)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(source), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [source])
  return settled === source ? <ShippedHighlightedCode source={source} lang={lang} /> : <PlainCode source={source} lang={lang} />
}

const CodeLine = memo(({ html }: { html: string }) => (
  <span className="line" dangerouslySetInnerHTML={{ __html: LINE.exec(html)?.[1] ?? html }} />
))

function WorkerCode({ source, lang }: CodeProps) {
  const key = useId()
  const theme = useOptionalResolvedTheme() === "dark" ? "github-dark" : "github-light"
  const resolvedLang = source.length <= SHIPPED_SIZE_CEILING ? resolveShikiLang(lang) : null
  const [highlighted, setHighlighted] = useState<HighlightResult | null>(null)

  useEffect(() => {
    listeners.set(key, setHighlighted)
    return () => {
      listeners.delete(key)
      highlighter.release(key)
    }
  }, [key])
  useEffect(() => {
    if (resolvedLang !== null) highlighter.submit(key, { source, lang: resolvedLang, theme })
  }, [key, resolvedLang, source, theme])

  if (highlighted === "failed") return <ShippedHighlightedCode source={source} lang={lang} />
  const isCurrent = highlighted !== null && highlighted.input.lang === resolvedLang && highlighted.input.theme === theme && source.startsWith(highlighted.input.source)
  if (!isCurrent) return <PlainCode source={source} lang={lang} />
  return (
    <code className={`${codeClass(lang)} shiki-highlighted`}>
      {highlighted.lines.flatMap((html, index) => index === 0 ? [<CodeLine key={index} html={html} />] : ["\n", <CodeLine key={index} html={html} />])}
      {source.slice(highlighted.input.source.length)}
    </code>
  )
}

const CODE_OF = { main: ShippedHighlightedCode, deferred: DeferredCode, worker: WorkerCode } as const

export function HighlightedCode(props: CodeProps) {
  const Code = CODE_OF[chatVariant().highlight]
  return <Code {...props} />
}