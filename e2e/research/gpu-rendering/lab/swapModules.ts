import { resolve } from "node:path"

const LAB = import.meta.dirname
const SWAPPED: Record<string, { replacement: string; onlyFor?: string }> = {
  "#client/components/messages/LiveTurnIndicator.tsx": { replacement: "chat/LabLiveTurnIndicator.tsx" },
  "#client/components/messages/HighlightedCode.tsx": { replacement: "chat/LabHighlightedCode.tsx" },
  "#client/components/lexical/markdown/renderMessage.tsx": { replacement: "chat/labRenderMessage.tsx" },
  "#client/stores/liveBlockStore.ts": { replacement: "chat/labLiveBlockStore.ts", onlyFor: "/LiveTurnIndicator.tsx" },
}

export function swapModules() {
  return {
    name: "kanna-lab-swap",
    enforce: "pre" as const,
    resolveId(source: string, importer: string | undefined) {
      const swap = SWAPPED[source]
      if (!swap || !importer || importer.startsWith(LAB)) return null
      return importer.split("?")[0]?.endsWith(swap.onlyFor ?? "") ? resolve(LAB, swap.replacement) : null
    },
  }
}
