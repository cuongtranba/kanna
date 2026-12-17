import { memo } from "react"
import { Brain, ChevronRight } from "lucide-react"
import { cn } from "#client/lib/utils.ts"
import { renderMarkdownToReact } from "#client/components/lexical/markdown/lexicalToReact.tsx"
import { createToggleStore } from "#client/lib/createToggleStore.ts"

const ThinkingBlockStore = createToggleStore("ThinkingBlock")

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
        className="group/thinking flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
      >
        <Brain className="h-3.5 w-3.5" />
        <span className="font-medium tracking-wider">Thinking</span>
        <ChevronRight
          className={cn(
            "h-3.5 w-3.5 transition-transform duration-200",
            expanded && "rotate-90"
          )}
        />
      </button>
      {expanded && (
        <div className="mt-2 border-l-2 border-muted-foreground/20 pl-3 text-sm text-muted-foreground italic prose prose-sm dark:prose-invert max-w-[70ch]">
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
