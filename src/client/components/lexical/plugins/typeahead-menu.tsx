import { useCallback, useLayoutEffect, useRef } from "react"
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react"
import type { LexicalEditor } from "lexical"
import { LexicalTypeaheadMenuPlugin } from "@lexical/react/LexicalTypeaheadMenuPlugin"
import type { MenuOption, MenuTextMatch, TriggerFn, TypeaheadMenuPluginProps } from "@lexical/react/LexicalTypeaheadMenuPlugin"
import { cn } from "../../../lib/utils"
import { TYPEAHEAD_MENU_ATTRIBUTE } from "../../../lib/typeaheadMenuAttribute"

export function useRegexTypeaheadTrigger(triggerRegex: RegExp): TriggerFn {
  return useCallback((text: string, _editor: LexicalEditor): MenuTextMatch | null => {
    const match = triggerRegex.exec(text)
    if (match === null) return null
    const leadOffset = match.index + (match[0].length - match[1].length)
    return {
      leadOffset,
      matchingString: match[2] ?? "",
      replaceableString: match[1],
    }
  }, [triggerRegex])
}

type TypeaheadPluginProps<T extends MenuOption> = Pick<TypeaheadMenuPluginProps<T>, "options" | "onQueryChange" | "onSelectOption" | "triggerFn" | "menuRenderFn">

export function TypeaheadPlugin<T extends MenuOption>(props: TypeaheadPluginProps<T>) {
  return <LexicalTypeaheadMenuPlugin<T> {...props} anchorClassName="invisible" preselectFirstItem={false} />
}

const LEXICAL_ACTIVE_OPTION_ID_PREFIX = "typeahead-item-"

const TYPEAHEAD_MENU_LABEL = {
  slash: "Slash commands",
  mention: "Mentions",
} as const

interface HighlightMemory {
  readonly query: string
  readonly options: readonly MenuOption[]
  readonly key: string
}

function highlightAfterRender(
  memory: HighlightMemory | null,
  query: string,
  options: readonly MenuOption[],
  selectedIndex: number | null,
): number {
  if (memory === null || memory.query !== query) return 0
  if (memory.options !== options) return Math.max(0, options.findIndex((option) => option.key === memory.key))
  if (selectedIndex === null || selectedIndex < 0 || selectedIndex >= options.length) return 0
  return selectedIndex
}

interface TypeaheadMenuProps<T extends MenuOption> {
  kind: keyof typeof TYPEAHEAD_MENU_LABEL
  query: string
  maxHeightClass: string
  rowClassName: string
  options: readonly T[]
  selectedIndex: number | null
  onHighlight: (index: number) => void
  onPick: (option: T) => void
  onRowPointerMove: (event: ReactMouseEvent<HTMLLIElement>, index: number) => void
  renderRow: (option: T) => ReactNode
  placeholder?: ReactNode
}

export function TypeaheadMenu<T extends MenuOption>({
  kind,
  query,
  maxHeightClass,
  rowClassName,
  options,
  selectedIndex,
  onHighlight,
  onPick,
  onRowPointerMove,
  renderRow,
  placeholder,
}: TypeaheadMenuProps<T>) {
  const listRef = useRef<HTMLUListElement>(null)
  const highlightRef = useRef<HighlightMemory | null>(null)

  useLayoutEffect(() => {
    if (options.length === 0) return
    const index = highlightAfterRender(highlightRef.current, query, options, selectedIndex)
    highlightRef.current = { query, options, key: options[index]?.key ?? "" }
    if (index !== selectedIndex) onHighlight(index)
  }, [query, options, selectedIndex, onHighlight])

  useLayoutEffect(() => {
    const selected = listRef.current?.querySelector('[role="option"][aria-selected="true"]')
    if (selected instanceof HTMLElement) selected.scrollIntoView({ block: "nearest" })
  }, [selectedIndex])

  return (
    <ul
      ref={listRef}
      role="listbox"
      aria-label={TYPEAHEAD_MENU_LABEL[kind]}
      {...{ [TYPEAHEAD_MENU_ATTRIBUTE]: kind }}
      className={cn(
        "absolute bottom-full left-0 mb-2 w-full max-w-md md:max-w-xl overflow-auto rounded-md border border-border bg-popover shadow-md",
        maxHeightClass,
      )}
    >
      {placeholder ?? options.map((option, index) => (
        <li
          key={option.key}
          ref={option.setRefElement}
          id={`${LEXICAL_ACTIVE_OPTION_ID_PREFIX}${index}`}
          tabIndex={-1}
          role="option"
          aria-selected={index === selectedIndex}
          onMouseDown={(event) => {
            event.preventDefault()
            onPick(option)
          }}
          onMouseMove={(event) => onRowPointerMove(event, index)}
          className={cn(rowClassName, index === selectedIndex && "bg-accent text-accent-foreground")}
        >
          {renderRow(option)}
        </li>
      ))}
    </ul>
  )
}
