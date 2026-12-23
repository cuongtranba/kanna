import { activeTabIdOf, collectPanes } from "#client/lib/paneTree/tree.ts"
import { isGroup, type PaneGroup, type PaneLeaf, type PaneNode, type SplitDirection } from "#client/lib/paneTree/types.ts"

export interface PaneExtent {
  readonly width: number
  readonly height: number
}

export const PANE_MIN_EXTENT: PaneExtent = { width: 360, height: 240 }

export interface FittedPaneTree {
  readonly root: PaneNode
  readonly anchors: ReadonlyMap<string, string>
  readonly renderKeys: ReadonlyMap<string, string>
  readonly spans: ReadonlyMap<string, { readonly counts: readonly number[]; readonly sourceSizes: readonly number[] }>
}

type Fit =
  | { readonly kind: "leaf"; readonly members: readonly PaneLeaf[] }
  | { readonly kind: "group"; readonly source: PaneGroup; readonly children: readonly Fit[]; readonly counts: readonly number[] }

interface Candidate {
  readonly fit: Fit
  readonly members: number
  readonly share: number
  readonly depth: number
}

const EMPTY_ANCHORS: ReadonlyMap<string, string> = new Map()

export function axisOf(direction: SplitDirection): keyof PaneExtent {
  return direction === "horizontal" ? "width" : "height"
}

export function requiredExtent(node: PaneNode, min: PaneExtent = PANE_MIN_EXTENT): PaneExtent {
  return measure(toFit(node), min)
}

export function foldPaneTree(
  root: PaneNode,
  focusedPaneId: string | null,
  previousAnchors: ReadonlyMap<string, string> = EMPTY_ANCHORS,
): FittedPaneTree & { readonly root: PaneLeaf } {
  const context = displayContext(focusedPaneId, previousAnchors)
  const folded = toLeaf(collectPanes(root), context)
  return { root: folded, anchors: context.anchors, renderKeys: context.renderKeys, spans: context.spans }
}

export function fitPaneTree(
  root: PaneNode,
  focusedPaneId: string | null,
  available: PaneExtent,
  previousAnchors: ReadonlyMap<string, string> = EMPTY_ANCHORS,
  min: PaneExtent = PANE_MIN_EXTENT,
): FittedPaneTree {
  let fit = toFit(root)
  let excess = overflow(fit, available, min)
  while (excess > 0) {
    const best = candidates(fit, 0)
      .map((candidate) => ({ ...candidate, excess: overflow(candidate.fit, available, min) }))
      .filter((candidate) => candidate.excess < excess)
      .sort((a, b) => a.members - b.members || b.depth - a.depth || a.share - b.share)[0]
    if (!best) break
    fit = best.fit
    excess = best.excess
  }

  const context = displayContext(focusedPaneId, previousAnchors)
  const display = toNode(fit, context)
  return { root: context.anchors.size === 0 ? root : display, anchors: context.anchors, renderKeys: context.renderKeys, spans: context.spans }
}

export function toSourceSizes(fitted: FittedPaneTree, groupId: string, displaySizes: readonly number[]): number[] {
  const span = fitted.spans.get(groupId)
  if (!span) return [...displaySizes]
  let start = 0
  return span.counts.flatMap((count, index) => {
    const slice = span.sourceSizes.slice(start, start + count)
    start += count
    const total = slice.reduce((sum, size) => sum + size, 0)
    const display = displaySizes[index] ?? 0
    return slice.map((size) => (total > 0 ? (display * size) / total : display / count))
  })
}

function foldLeaves(members: readonly PaneLeaf[], focusedPaneId: string | null): PaneLeaf {
  const owner = members.find((pane) => pane.id === focusedPaneId) ?? members[0]
  const tabs = members.flatMap((pane) => pane.tabs)
  return {
    kind: "pane",
    id: owner?.id ?? "",
    tabs,
    focusedTabId: (owner ? activeTabIdOf(owner) : null) ?? tabs[0]?.tabId ?? null,
  }
}

function toFit(node: PaneNode): Fit {
  if (!isGroup(node)) return { kind: "leaf", members: [node] }
  return { kind: "group", source: node, children: node.children.map(toFit), counts: node.children.map(() => 1) }
}

function membersOf(fit: Fit): readonly PaneLeaf[] {
  return fit.kind === "leaf" ? fit.members : fit.children.flatMap(membersOf)
}

function measure(fit: Fit, min: PaneExtent): PaneExtent {
  if (fit.kind === "leaf") return min
  const parts = fit.children.map((child) => measure(child, min))
  const along = axisOf(fit.source.direction)
  const sum = parts.reduce((total, part) => total + part[along], 0)
  const across = Math.max(...parts.map((part) => part[along === "width" ? "height" : "width"]))
  return along === "width" ? { width: sum, height: across } : { width: across, height: sum }
}

function overflow(fit: Fit, available: PaneExtent, min: PaneExtent): number {
  const needed = measure(fit, min)
  return Math.max(0, needed.width - available.width) + Math.max(0, needed.height - available.height)
}

function shareOf(group: Extract<Fit, { kind: "group" }>, index: number): number {
  const start = group.counts.slice(0, index).reduce((sum, count) => sum + count, 0)
  return group.source.sizes.slice(start, start + (group.counts[index] ?? 0)).reduce((sum, size) => sum + size, 0)
}

function candidates(fit: Fit, depth: number): Candidate[] {
  if (fit.kind === "leaf") return []
  const own = fit.children.slice(0, -1).map((_, index) => mergeAt(fit, index, depth))
  const nested = fit.children.flatMap((child, index) =>
    candidates(child, depth + 1).map((candidate) => ({
      ...candidate,
      fit: { ...fit, children: fit.children.map((existing, at) => (at === index ? candidate.fit : existing)) },
    })))
  return [...own, ...nested]
}

function mergeAt(group: Extract<Fit, { kind: "group" }>, index: number, depth: number): Candidate {
  const left = group.children[index]
  const right = group.children[index + 1]
  const merged: Fit = { kind: "leaf", members: [...(left ? membersOf(left) : []), ...(right ? membersOf(right) : [])] }
  const children = [...group.children.slice(0, index), merged, ...group.children.slice(index + 2)]
  const counts = [
    ...group.counts.slice(0, index),
    (group.counts[index] ?? 0) + (group.counts[index + 1] ?? 0),
    ...group.counts.slice(index + 2),
  ]
  return {
    fit: children.length === 1 ? merged : { ...group, children, counts },
    members: merged.members.length,
    share: shareOf(group, index) + shareOf(group, index + 1),
    depth,
  }
}

interface DisplayContext {
  readonly focusedPaneId: string | null
  readonly previousAnchors: ReadonlyMap<string, string>
  readonly anchors: Map<string, string>
  readonly renderKeys: Map<string, string>
  readonly spans: Map<string, { counts: readonly number[]; sourceSizes: readonly number[] }>
}

function displayContext(focusedPaneId: string | null, previousAnchors: ReadonlyMap<string, string>): DisplayContext {
  return { focusedPaneId, previousAnchors, anchors: new Map(), renderKeys: new Map(), spans: new Map() }
}

function toLeaf(members: readonly PaneLeaf[], context: DisplayContext): PaneLeaf {
  const [only] = members
  if (only && members.length === 1) return only
  const folded = foldLeaves(members, context.focusedPaneId)
  const ids = members.map((pane) => pane.id)
  const setKey = ids.join(" ")
  const previous = context.previousAnchors.get(setKey)
  const anchor = previous !== undefined && ids.includes(previous) ? previous : folded.id
  context.anchors.set(setKey, anchor)
  context.renderKeys.set(folded.id, anchor)
  return folded
}

function toNode(fit: Fit, context: DisplayContext): PaneNode {
  if (fit.kind === "leaf") return toLeaf(fit.members, context)

  const children = fit.children.map((child) => toNode(child, context))
  if (fit.counts.every((count) => count === 1)) {
    const unchanged = children.every((child, index) => child === fit.source.children[index])
    return unchanged ? fit.source : { ...fit.source, children }
  }

  context.spans.set(fit.source.id, { counts: fit.counts, sourceSizes: fit.source.sizes })
  const shares = fit.counts.map((_, index) => shareOf(fit, index))
  const total = shares.reduce((sum, share) => sum + share, 0)
  return {
    kind: "group",
    id: fit.source.id,
    direction: fit.source.direction,
    children,
    sizes: shares.map((share) => (total > 0 ? share / total : 1 / shares.length)),
  }
}
