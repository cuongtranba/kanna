import type { DatasetDecl } from "#shared/genui/index.ts"
import type { HarnessSection } from "#shared/harness-profile.ts"
import { resolveChatHarness } from "#server/claude-session-config.ts"
import type { EventStore } from "#server/event-store.ts"
import { repairMermaidSource } from "#shared/mermaidRepair.ts"
import type { GenUIDatasetService } from "#server/genui/dataset-service.ts"
import { isGenUIEnabled } from "#server/genui/genui-config.ts"
import { createGenUIGuard } from "#server/genui/genui-guard.ts"
import { createMermaidGuard } from "#server/mermaid-guard.ts"
import { parseMermaid } from "#server/mermaid-parse.adapter.ts"
import type { ModelEscalation } from "#server/model-escalation.ts"
import { composeTurnEndGuards, type TurnEndGuard } from "#server/turn-end-guard.ts"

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
