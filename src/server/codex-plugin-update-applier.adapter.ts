import type { PackageUpdateApplier } from "#shared/packages/types.ts"
import { createCliPluginUpdateApplier } from "#server/package-apply-command.adapter.ts"

export function createCodexPluginUpdateApplier(codexBinary: string | null): PackageUpdateApplier {
  return createCliPluginUpdateApplier(codexBinary, {
    kind: "codex-plugin",
    cli: "codex",
    refreshCommand: (binary) => [binary, "plugin", "marketplace", "upgrade"],
    installCommand: (binary, pkg) => [binary, "plugin", "add", pkg.name],
    installLabel: "codex plugin add",
  })
}
