import {
  createContext,
  useCallback,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react"
import { Button } from "#client/components/ui/button.tsx"
import {
  ChevronRight,
  Copy,
  Check,
  type LucideIcon,
} from "lucide-react"
import { cn } from "#client/lib/utils.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { useCopyFeedback, type CopyFeedbackPorts } from "#client/stores/copyFeedbackStore.ts"
import { createToggleStore } from "#client/lib/createToggleStore.ts"

const ExpandableRowStore = createToggleStore("ExpandableRow")

export const JUMP_TARGET_CLASS = "rounded-lg outline-none data-[jump-target]:ring-2 data-[jump-target]:ring-ring"

export const TRANSCRIPT_DISCLOSURE_CLASS =
  "group/disclosure grid cursor-pointer grid-cols-[auto_1fr] items-center gap-1 rounded-[7px] text-left text-sm text-footer-text transition-colors duration-150 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none"

export const TRANSCRIPT_CODE_CLASS = "rounded-[12px] bg-pre-bg p-[14px] font-mono text-13 leading-[1.5] text-foreground"

export type OpenLocalLinkTarget = {
  path: string
  line?: number
  column?: number
  clientX?: number
  clientY?: number
  trigger?: "click" | "contextmenu"
}
type OpenLocalLinkHandler = (target: OpenLocalLinkTarget) => void

const defaultOpenLocalLink: OpenLocalLinkHandler = () => {}

const OpenLocalLinkContext = createContext<OpenLocalLinkHandler>(defaultOpenLocalLink)

export function OpenLocalLinkProvider({
  children,
  onOpenLocalLink,
}: {
  children: ReactNode
  onOpenLocalLink?: OpenLocalLinkHandler
}) {
  return (
    <OpenLocalLinkContext.Provider value={onOpenLocalLink ?? defaultOpenLocalLink}>
      {children}
    </OpenLocalLinkContext.Provider>
  )
}

export function LucideIconWrapper({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return <Icon className={className} />
}

export function MetaRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center justify-start gap-3 text-footer-text", className)}>
      {children}
    </div>
  )
}

export function MetaContent({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center gap-1.5 text-sm text-muted-foreground", className)}>
      {children}
    </div>
  )
}

export function MetaLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("min-w-0", className)}>{children}</span>
}

export function MetaText({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>
}

export function RuledLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <MetaRow className={cn("px-0.5 text-13", className)}>
      <div className="h-px w-full bg-border" />
      <MetaLabel className="shrink-0 whitespace-nowrap tabular-nums text-muted-foreground">
        {children}
      </MetaLabel>
      <div className="h-px w-full bg-border" />
    </MetaRow>
  )
}

interface ExpandableRowProps {
  children: ReactNode
  expandedContent: ReactNode
  defaultExpanded?: boolean
}

function ExpandableRowInner({ children, expandedContent }: Omit<ExpandableRowProps, "defaultExpanded">) {
  const expanded = ExpandableRowStore.useScopedStore((s) => s.value)
  const setExpanded = ExpandableRowStore.useScopedStore((s) => s.set)

  return (
    <div className="flex flex-col w-full">

      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className={cn(TRANSCRIPT_DISCLOSURE_CLASS, expanded && "text-foreground")}
      >
        <div className="grid grid-cols-[auto_1fr] items-center gap-1.5">
          {children}
        </div>
        <ChevronRight
          aria-hidden
          strokeWidth={1.7}
          className={cn("size-4 text-chevron opacity-0 transition-[transform,opacity] duration-200 group-hover/disclosure:opacity-100 group-focus-visible/disclosure:opacity-100 motion-reduce:transition-none", expanded && "rotate-90 opacity-100")}
        />
      </button>
      {expanded && expandedContent}
    </div>
  )
}

export function ExpandableRow({ children, expandedContent, defaultExpanded = false }: ExpandableRowProps) {
  return (
    <ExpandableRowStore.Provider init={defaultExpanded}>
      <ExpandableRowInner expandedContent={expandedContent}>{children}</ExpandableRowInner>
    </ExpandableRowStore.Provider>
  )
}

export const TOOL_ROW_LINK_CLASS = "pointer-events-auto min-w-0 cursor-pointer truncate rounded-[4px] font-[550] text-foreground underline decoration-chevron underline-offset-[3px] transition-colors duration-150 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none"

interface DisclosureRowProps {
  label: string
  children: ReactNode
  expandedContent: ReactNode
}

function DisclosureRowInner({ label, children, expandedContent }: DisclosureRowProps) {
  const expanded = ExpandableRowStore.useScopedStore((s) => s.value)
  const setExpanded = ExpandableRowStore.useScopedStore((s) => s.set)

  return (
    <div className="flex w-full min-w-0 flex-col">
      <div className={cn("group/disclosure relative flex min-w-0 items-center gap-1.5 text-sm text-footer-text transition-colors duration-150 hover:text-foreground motion-reduce:transition-none", expanded && "text-foreground")}>
        <button
          type="button"
          aria-label={label}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="peer absolute inset-0 cursor-pointer rounded-[7px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
        />
        <div className="pointer-events-none relative flex min-w-0 flex-1 items-center gap-1.5 break-words">
          {children}
        </div>
        <ChevronRight
          aria-hidden
          strokeWidth={1.7}
          className={cn("pointer-events-none relative size-4 shrink-0 text-chevron opacity-0 transition-[transform,opacity] duration-200 group-hover/disclosure:opacity-100 peer-focus-visible:opacity-100 motion-reduce:transition-none", expanded && "rotate-90 opacity-100")}
        />
      </div>
      {expanded && expandedContent}
    </div>
  )
}

export function DisclosureRow({ label, children, expandedContent }: DisclosureRowProps) {
  return (
    <ExpandableRowStore.Provider init={false}>
      <DisclosureRowInner label={label} expandedContent={expandedContent}>{children}</DisclosureRowInner>
    </ExpandableRowStore.Provider>
  )
}

export function MetaCodeBlock({
  label,
  children,
  copyText,
  ports,
}: {
  label: ReactNode
  children: ReactNode
  copyText?: string
  ports?: CopyFeedbackPorts
}) {
  const { copied, copy } = useCopyFeedback(ports)
  const textContent = copyText ?? extractText(children)
  const handleCopy = useCallback(() => { runDetached("copy code", copy(textContent)) }, [copy, textContent])

  return (
    <div>
      <span className="text-13 text-muted-foreground">{label}</span>
      <div className="relative group/codeblock">
        <pre className={cn(TRANSCRIPT_CODE_CLASS, "my-1.5 max-h-64 w-full overflow-auto whitespace-pre-wrap wrap-anywhere")}>
          {children}
        </pre>
        <Button
          variant="ghost"
          size="icon"
          aria-label={copied ? "Copied" : "Copy code"}
          className={cn(
            "absolute top-[6px] right-[6px] z-10 h-11 w-11 md:h-7 md:w-7 rounded-[7px] text-muted-foreground opacity-100 md:opacity-0 md:group-hover/codeblock:opacity-100 transition-opacity [@media(hover:none)]:!opacity-100",
            !copied && "hover:text-foreground",
            copied && "hover:!bg-transparent hover:!border-transparent"
          )}
          onClick={handleCopy}
        >
          {copied ? <Check className="h-3.5 w-3.5 text-success-text" /> : <Copy className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  )
}

export function MetaPill({ children, icon: Icon, className }: { children: ReactNode; icon?: LucideIcon; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full bg-chip px-2 py-0.5 text-footer-text", className)}>
      {Icon && <Icon className="h-3 w-3 text-muted-foreground" />}
      {children}
    </span>
  )
}

export function VerticalLineContainer({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-[auto_1fr] gap-2 min-w-0", className)}>
      <div className=" min-w-5 flex flex-col relative items-center justify-center">
        <div className="min-h-full w-px bg-border" />
      </div>
      <div className="-ml-[1px] min-w-0 overflow-hidden">
        {children}
      </div>
    </div>
  )
}

type NodeWithChildren = { props: { children?: ReactNode } }
function hasChildren(v: ReactNode): v is NodeWithChildren & ReactNode {
  return typeof v === "object" && v !== null && "props" in v
}

function extractText(node: ReactNode): string {
  if (typeof node === "string") {
    return node
  }
  if (typeof node === "number") {
    return String(node)
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join("")
  }
  if (hasChildren(node)) {
    return extractText(node.props.children)
  }
  return ""
}

function PreBlock({
  children,
  ports,
  copyText,
  ...props
}: ComponentPropsWithoutRef<"pre"> & { ports?: CopyFeedbackPorts; copyText?: string }) {
  const { copied, copy } = useCopyFeedback(ports)
  const textContent = copyText ?? extractText(children)
  const handleCopy = () => { runDetached("copy code", copy(textContent)) }

  return (
    <div className="relative overflow-x-auto max-w-full min-w-0 no-code-highlight group/pre">
      <pre className="min-w-0 rounded-[12px] p-[14px] [.no-pre-highlight_&]:bg-background" {...props}>{children}</pre>
      <Button
        variant="ghost"
        size="icon"
        aria-label={copied ? "Copied" : "Copy code"}
        className={cn(
          "absolute top-[35px] -translate-y-[50%] -translate-x-[1px] rounded-md right-1.5 h-11 w-11 md:h-8 md:w-8 text-muted-foreground opacity-100 md:opacity-0 md:group-hover/pre:opacity-100 transition-opacity [@media(hover:none)]:!opacity-100",
          !copied && "hover:text-foreground",
          copied && "hover:!bg-transparent hover:!border-transparent"
        )}
        onClick={handleCopy}
      >
        {copied ? <Check className="h-4 w-4 text-success-text" /> : <Copy className="h-4 w-4" />}
      </Button>
    </div>
  )
}

export function MermaidFallbackCodeBlock({
  source,
  ports,
  highlightLine,
}: {
  source: string
  ports?: CopyFeedbackPorts
  highlightLine?: number
}) {
  if (highlightLine === undefined) {
    return (
      <PreBlock ports={ports}>
        <code className="block text-xs whitespace-pre language-mermaid">{source}</code>
      </PreBlock>
    )
  }

  return (
    <PreBlock ports={ports} copyText={source}>
      <code className="grid grid-cols-[auto_1fr] text-xs language-mermaid">
        {source.split("\n").flatMap((line, index) => {
          const lineNumber = index + 1
          const isErrorLine = lineNumber === highlightLine
          return [
            <span
              key={`gutter-${lineNumber}`}
              aria-hidden="true"
              className={cn(
                "select-none pr-3 text-right tabular-nums",
                isErrorLine ? "bg-muted font-medium text-destructive" : "text-muted-foreground/60"
              )}
            >
              {lineNumber}
            </span>,
            <span
              key={`line-${lineNumber}`}
              className={cn("whitespace-pre", isErrorLine && "bg-muted text-destructive")}
            >
              {line.length > 0 ? line : " "}
            </span>,
          ]
        })}
      </code>
    </PreBlock>
  )
}
