import { useSlashCommandsStore } from "#client/stores/slashCommandsStore.ts"
import type { SlashCommand } from "#shared/types.ts"

const EMPTY: SlashCommand[] = []

export function selectSlashCommands(
  state: { byProjectId: Record<string, SlashCommand[]> },
  projectId: string | null,
): SlashCommand[] {
  if (!projectId) return EMPTY
  return state.byProjectId[projectId] ?? EMPTY
}

export function useSlashCommands(projectId: string | null): SlashCommand[] {
  return useSlashCommandsStore((state) => selectSlashCommands(state, projectId))
}
