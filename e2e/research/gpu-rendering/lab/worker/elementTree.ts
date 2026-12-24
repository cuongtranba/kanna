import { createElement, Fragment, isValidElement, type ComponentType, type ReactNode } from "react"
import { KannaUiBlock } from "#client/components/genui/KannaUiBlock.tsx"
import { KannaUiIntentChip } from "#client/components/genui/KannaUiIntentChip.tsx"
import { LocalFileLinkCard } from "#client/components/messages/LocalFileLinkCard.tsx"
import { MermaidDiagram } from "#client/components/messages/MermaidDiagram.tsx"
import { ThinkingBlock } from "#client/components/messages/ThinkingBlock.tsx"
import { MessageCodeBlock } from "#client/components/lexical/markdown/MessageCodeBlock.tsx"

export type PlainNode = string | number | null | PlainNode[] | PlainElement

export interface PlainElement {
  type: string
  key: string | null
  props: Record<string, string | number | boolean>
  children: PlainNode
}

type ElementType = ComponentType<never> | typeof Fragment

const COMPONENTS: ReadonlyMap<string, ElementType> = new Map<string, ElementType>([
  ["Fragment", Fragment],
  ["KannaUiBlock", KannaUiBlock],
  ["KannaUiIntentChip", KannaUiIntentChip],
  ["LocalFileLinkCard", LocalFileLinkCard],
  ["MermaidDiagram", MermaidDiagram],
  ["MessageCodeBlock", MessageCodeBlock],
  ["ThinkingBlock", ThinkingBlock],
])
const NAMES = new Map(Array.from(COMPONENTS, ([name, component]) => [component as object | symbol, name]))

function plainProps(props: object): PlainElement["props"] {
  return Object.fromEntries(Object.entries(props).filter(([name, value]) => name !== "children" && value !== undefined).map(([name, value]) => {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return [name, value]
    throw new Error(`the prop ${name} cannot leave the worker`)
  }))
}

export function toPlainTree(node: ReactNode): PlainNode {
  if (typeof node === "string" || typeof node === "number") return node
  if (Array.isArray(node)) return node.map(toPlainTree)
  if (!isValidElement<{ children?: ReactNode }>(node)) return null
  const type = typeof node.type === "string" ? node.type : NAMES.get(node.type)
  if (type === undefined) throw new Error(`no name for the component ${String(node.type)}`)
  return { type, key: node.key, props: plainProps(node.props), children: toPlainTree(node.props.children) }
}

export function fromPlainTree(node: PlainNode): ReactNode {
  if (node === null || typeof node !== "object") return node
  if (Array.isArray(node)) return node.map(fromPlainTree)
  const type = COMPONENTS.get(node.type) ?? node.type
  return createElement(type as string, { ...node.props, key: node.key }, fromPlainTree(node.children))
}
