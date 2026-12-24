import { resolve } from "node:path"

const LAB = import.meta.dirname
const SWAPPED: Record<string, string> = {
  "#client/components/messages/LiveTurnIndicator.tsx": "chat/LabLiveTurnIndicator.tsx",
  "#client/components/messages/HighlightedCode.tsx": "chat/LabHighlightedCode.tsx",
  "#client/components/lexical/markdown/renderMessage.tsx": "chat/labRenderMessage.tsx",
}

export function swapModules() {
  return {
    name: "kanna-lab-swap",
    enforce: "pre" as const,
    resolveId(source: string, importer: string | undefined) {
      const replacement = SWAPPED[source]
      return replacement && importer && !importer.startsWith(LAB) ? resolve(LAB, replacement) : null
    },
  }
}
