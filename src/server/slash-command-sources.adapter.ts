import path from "node:path"
import { openClaudeCliCommands } from "#server/claude-cli-commands.ts"
import { createClaudeCliCommandFile } from "#server/claude-cli-commands-file.adapter.ts"
import { LocalCatalogService } from "#server/local-catalog.ts"
import { defaultHomeDir, scanLocalCatalog, statMtimes } from "#server/local-catalog-io.adapter.ts"

export async function createSlashCommandSources(dataDir: string, onCliCommandsChange: () => void, homeDir: string = defaultHomeDir()) {
  const localCatalog = new LocalCatalogService({
    scan: scanLocalCatalog,
    statMtimes,
    homeDir,
  })
  const cliCommands = await openClaudeCliCommands(
    createClaudeCliCommandFile(path.join(dataDir, "claude-cli-commands.json")),
    onCliCommandsChange,
  )
  return { localCatalog, cliCommands }
}
