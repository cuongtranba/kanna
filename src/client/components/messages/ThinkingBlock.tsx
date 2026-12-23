import { memo } from "react"
import { Brain, ChevronRight } from "lucide-react"
import { cn } from "#client/lib/utils.ts"
import { renderMarkdownToReact } from "#client/components/lexical/markdown/lexicalToReact.tsx"
import { createToggleStore } from "#client/lib/createToggleStore.ts"

const ThinkingBlockStore = createToggleStore("ThinkingBlock")

export const THINKING_BODY_CLASS =
  "prose prose-sm mt-2 max-w-[70ch] border-l border-border pl-3 text-sm leading-[1.6] text-muted-foreground dark:prose-invert"

interface Props {
  content: string
}

function ThinkingBlockInner({ content }: Props) {
  const expanded = ThinkingBlockStore.useScopedStore((s) => s.value)
  const setExpanded = ThinkingBlockStore.useScopedStore((s) => s.set)
  const trimmed = content.trim()
  if (trimmed.length === 0) return null

  return (
    <div className="my-3 first:mt-0 last:mb-0">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className="group/thinking flex cursor-pointer items-center gap-1.5 rounded-[7px] text-13 text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none"
      >
        <Brain aria-hidden strokeWidth={1.7} className="size-4" />
        <span>Thinking</span>
        <ChevronRight
          aria-hidden
          strokeWidth={1.7}
          className={cn(
            "size-3.5 text-chevron transition-transform duration-200 motion-reduce:transition-none",
            expanded && "rotate-90"
          )}
        />
      </button>
      {expanded && (
        <div className={THINKING_BODY_CLASS}>
          {renderMarkdownToReact(trimmed)}
        </div>
      )}
    </div>
  )
}

export const ThinkingBlock = memo(({ content }: Props) => (
  <ThinkingBlockStore.Provider init={false}>
    <ThinkingBlockInner content={content} />
  </ThinkingBlockStore.Provider>
))
