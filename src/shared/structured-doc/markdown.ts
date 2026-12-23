
import type { List, Root } from "mdast"
import { fromMarkdown } from "mdast-util-from-markdown"
import { gfmFromMarkdown } from "mdast-util-gfm"
import { gfm } from "micromark-extension-gfm"

import type {
  AppendRequest,
  ReplaceItemRequest,
  ReplaceRequest,
  SectionInfo,
  SectionQuery,
  StructuredDoc,
  StructuredDocAppendResult,
  StructuredDocQueryResult,
  StructuredDocReplaceItemResult,
  StructuredDocReplaceResult,
} from "#shared/structured-doc/types.ts"

interface Section {
  headingRaw: string
  normalized: string
  depth: number
  startOffset: number
  bodyStart: number
  endOffset: number
}

function parse(content: string): Root {
  return fromMarkdown(content, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  })
}

function stripHeadingMarks(raw: string): string {
  return raw.replace(/^#+\s*/, "").trim()
}

function normalizeHeading(raw: string): string {
  return stripHeadingMarks(raw).toLowerCase()
}

function offset(point: { offset?: number } | undefined, fallback: number): number {
  return point?.offset ?? fallback
}

function computeSections(content: string, root: Root): Section[] {
  const kids = root.children
  const out: Section[] = []
  for (let i = 0; i < kids.length; i++) {
    const node = kids[i]
    if (node.type !== "heading" || node.depth !== 2 || !node.position) continue
    const startOffset = offset(node.position.start, 0)
    const bodyStart = offset(node.position.end, startOffset)
    let endOffset = content.length
    for (let j = i + 1; j < kids.length; j++) {
      const next = kids[j]
      if (next.type === "heading" && next.depth <= 2 && next.position) {
        endOffset = offset(next.position.start, content.length)
        break
      }
    }
    const headingRaw = content.slice(startOffset, bodyStart)
    out.push({
      headingRaw,
      normalized: normalizeHeading(headingRaw),
      depth: 2,
      startOffset,
      bodyStart,
      endOffset,
    })
  }
  return out
}

function matchesAny(sec: Section, wanted: readonly string[]): boolean {
  return wanted.some((w) => sec.normalized.startsWith(normalizeHeading(w)))
}

function firstListInSection(root: Root, sec: Section): List | null {
  for (const node of root.children) {
    if (node.type !== "list" || !node.position) continue
    const start = offset(node.position.start, -1)
    const end = offset(node.position.end, -1)
    if (start >= sec.bodyStart && end <= sec.endOffset) return node
  }
  return null
}

function sectionText(content: string, root: Root, sec: Section, limit?: number): string {
  const full = content.slice(sec.startOffset, sec.endOffset)
  if (limit == null || limit < 1) return full
  const list = firstListInSection(root, sec)
  if (!list || list.children.length <= limit) return full
  const keptItem = list.children[limit - 1]
  if (!keptItem.position) return full
  const keptEnd = offset(keptItem.position.end, sec.endOffset)
  const listEnd = offset(list.position?.end, sec.endOffset)
  const dropped = list.children.length - limit
  const head = content.slice(sec.startOffset, keptEnd)
  const tail = content.slice(listEnd, sec.endOffset)
  return `${head}\n_(+${dropped} older entries omitted; query without listLimit to see all)_${tail}`
}

function renderSection(heading: string, body: string): string {
  return body.length > 0 ? `${heading}\n\n${body}\n` : `${heading}\n`
}

function appendNewSection(content: string, section: string, render: (heading: string) => string): string {
  const heading = section.startsWith("#") ? section : `## ${section}`
  const sep = content.length === 0 || content.endsWith("\n") ? "" : "\n"
  return `${content}${sep}\n${render(heading)}`
}

function findSection(sections: readonly Section[], name: string): Section | undefined {
  const q = normalizeHeading(name)
  return sections.find((s) => s.normalized.startsWith(q))
}

export const markdownDoc: StructuredDoc = {
  format: "markdown",

  sections(content: string): readonly SectionInfo[] {
    const root = parse(content)
    return computeSections(content, root).map((s) => ({
      heading: stripHeadingMarks(s.headingRaw),
      normalized: s.normalized,
      depth: s.depth,
    }))
  },

  query(content: string, q: SectionQuery): StructuredDocQueryResult {
    const root = parse(content)
    const sections = computeSections(content, root)
    const wanted = q.sections && q.sections.length > 0 ? q.sections : null

    const matched: string[] = []
    const parts: string[] = []
    for (const sec of sections) {
      if (wanted && !matchesAny(sec, wanted)) continue
      matched.push(sec.normalized)
      parts.push(sectionText(content, root, sec, q.listLimit).replace(/\s+$/, ""))
    }

    const missing = wanted
      ? wanted
          .map(normalizeHeading)
          .filter((w) => !sections.some((s) => s.normalized.startsWith(w)))
      : []

    return {
      content: parts.length > 0 ? `${parts.join("\n\n")}\n` : "",
      matched,
      missing,
    }
  },

  listItems(content: string, section: string): readonly string[] {
    const root = parse(content)
    const sections = computeSections(content, root)
    const target = findSection(sections, section)
    if (!target) return []
    const list = firstListInSection(root, target)
    if (!list) return []
    return list.children.flatMap((item) => {
      if (!item.position) return []
      const start = offset(item.position.start, target.bodyStart)
      const end = offset(item.position.end, target.endOffset)
      return [content.slice(start, end).replace(/\s+$/, "")]
    })
  },

  append(content: string, req: AppendRequest): StructuredDocAppendResult {
    const root = parse(content)
    const sections = computeSections(content, root)
    const entry = req.entry.replace(/\n+$/, "")
    const target = findSection(sections, req.section)

    if (!target) {
      return { content: appendNewSection(content, req.section, (heading) => `${heading}\n\n${entry}\n`), created: true }
    }

    if ((req.position ?? "bottom") === "top") {
      const before = content.slice(0, target.bodyStart)
      const after = content.slice(target.bodyStart)
      const gap = after.startsWith("\n") ? "" : "\n"
      return { content: `${before}\n\n${entry}${gap}${after}`, created: false }
    }

    const body = content.slice(target.startOffset, target.endOffset).replace(/\s+$/, "")
    const rest = content.slice(target.endOffset).replace(/^\n+/, "")
    const tail = rest.length > 0 ? `\n\n${rest}` : "\n"
    return { content: `${content.slice(0, target.startOffset)}${body}\n${entry}${tail}`, created: false }
  },

  replace(content: string, req: ReplaceRequest): StructuredDocReplaceResult {
    const root = parse(content)
    const sections = computeSections(content, root)
    const body = req.body.replace(/\n+$/, "")
    const target = findSection(sections, req.section)

    if (!target) {
      return { content: appendNewSection(content, req.section, (heading) => renderSection(heading, body)), created: true }
    }

    const before = content.slice(0, target.bodyStart)
    const rest = content.slice(target.endOffset).replace(/^\n+/, "")
    const tail = rest.length > 0 ? `\n${rest}` : ""
    return { content: `${renderSection(before, body)}${tail}`, created: false }
  },

  replaceItem(content: string, req: ReplaceItemRequest): StructuredDocReplaceItemResult {
    const root = parse(content)
    const sections = computeSections(content, root)
    const target = findSection(sections, req.section)
    if (!target) return { content, replaced: false }

    const list = firstListInSection(root, target)
    if (!list || req.index < 0 || req.index >= list.children.length) {
      return { content, replaced: false }
    }

    const item = list.children[req.index]
    if (!item?.position) return { content, replaced: false }
    const start = offset(item.position.start, -1)
    const end = offset(item.position.end, -1)
    if (start < 0 || end < start) return { content, replaced: false }

    const raw = content.slice(start, end)
    const trailing = raw.slice(raw.replace(/\s+$/, "").length)
    return {
      content: `${content.slice(0, start)}${req.text}${trailing}${content.slice(end)}`,
      replaced: true,
    }
  },
}

export const __testing = { normalizeHeading }
