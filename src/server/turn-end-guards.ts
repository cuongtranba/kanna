import type { DatasetDecl } from "#shared/genui/index.ts"
import type { HarnessSection } from "#shared/harness-profile.ts"
import { resolveChatHarness } from "./claude-session-config"
import type { EventStore } from "./event-store"
import { repairMermaidSource } from "#shared/mermaidRepair.ts"
import type { GenUIDatasetService } from "./genui/dataset-service"
import { isGenUIEnabled } from "./genui/genui-config"
import { createGenUIGuard } from "./genui/genui-guard"
import { createMermaidGuard } from "./mermaid-guard"
import { parseMermaid } from "./mermaid-parse.adapter"
import type { ModelEscalation } from "./model-escalation"
import { composeTurnEndGuards, type TurnEndGuard } from "./turn-end-guard"

function whenSectionOn(
  guard: TurnEndGuard,
  section: HarnessSection,
  sectionOn: (chatId: string, section: HarnessSection) => boolean,
): TurnEndGuard {
  return {
    check: async (chatId, assistantText) => {
      if (sectionOn(chatId, section)) await guard.check(chatId, assistantText)
    },
  }
}

export interface CoordinatorTurnEndGuards {
  claude: TurnEndGuard
  codex: TurnEndGuard
}

export function createCoordinatorTurnEndGuards(args: {
  genuiDatasets: GenUIDatasetService | undefined
  buildEscalation: (opts: { name: string; enabled: boolean }) => ModelEscalation
  mermaidGuardEnabled: boolean
  store: Pick<EventStore, "getChat" | "getProject">
}): CoordinatorTurnEndGuards {
  const sectionOn = (chatId: string, section: HarnessSection): boolean => {
    const chat = args.store.getChat(chatId)
    if (!chat) return true
    return resolveChatHarness(chat, (id) => args.store.getProject(id) ?? undefined).sections[section]
  }
  const checkGenUIDataset = async (chatId: string, decl: DatasetDecl) =>
    (args.genuiDatasets ? await args.genuiDatasets.checkResolvable(chatId, decl) : null)
  const genuiEscalation = args.buildEscalation({ name: "genui", enabled: isGenUIEnabled() })
  return {
    codex: whenSectionOn(createGenUIGuard(genuiEscalation, checkGenUIDataset, false), "genui", sectionOn),
    claude: composeTurnEndGuards(
      whenSectionOn(
        createMermaidGuard({
          escalation: args.buildEscalation({ name: "mermaid", enabled: args.mermaidGuardEnabled }),
          parse: parseMermaid,
          repair: (source) => {
            const result = repairMermaidSource(source)
            return { source: result.source, repaired: result.repairs.length > 0 }
          },
        }),
        "mermaid",
        sectionOn,
      ),
      whenSectionOn(createGenUIGuard(genuiEscalation, checkGenUIDataset, true), "genui", sectionOn),
    ),
  }
}
