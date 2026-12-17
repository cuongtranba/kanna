import { skillUpdateApplier } from "#server/skill-update-applier.adapter.ts"
import { createClaudePluginUpdateApplier } from "#server/claude-plugin-update-applier.adapter.ts"
import { createCodexPluginUpdateApplier } from "#server/codex-plugin-update-applier.adapter.ts"
import { resolveCodexBinary } from "#server/codex-plugin-update-checker.adapter.ts"
import type { PackageUpdateApplier } from "#shared/packages/types.ts"

export function buildPackageUpdateAppliers(claudeBinary: string | null): PackageUpdateApplier[] {
  return [
    skillUpdateApplier,
    createClaudePluginUpdateApplier(claudeBinary),
    createCodexPluginUpdateApplier(resolveCodexBinary()),
  ]
}
