import { Blocks } from "lucide-react"
import type { WorkspaceCrumb } from "#client/components/workspace/WorkspaceHeader.tsx"
import { PluginBoundary } from "#client/plugins/PluginBoundary.tsx"
import { selectPluginFooterPanels, selectPluginSidebarItems, usePluginContributionsStore } from "#client/stores/pluginContributionsStore.ts"
import { PageTopBar } from "#client/app/PageHeader.tsx"
import { PLUGIN_THEME } from "#client/app/PluginsFooterSlot.tsx"

export interface PluginPageProps {
  readonly pluginId: string
  readonly surfaceId: string
}

export function PluginPage({ pluginId, surfaceId }: PluginPageProps) {
  const panels = usePluginContributionsStore(selectPluginFooterPanels)
  const items = usePluginContributionsStore(selectPluginSidebarItems)
  const panel = panels.find((entry) => entry.pluginId === pluginId && entry.surfaceId === surfaceId)
  const title = items.find((item) => item.pluginId === pluginId && item.surface === surfaceId)?.title ?? pluginId
  const trail = (): readonly WorkspaceCrumb[] => [{ label: title }]

  if (!panel) {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-background">
        <PageTopBar trail={trail} />
        <div
          className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-sm leading-[1.65] text-muted-foreground"
          data-testid={`plugin-page-missing:${pluginId}:${surfaceId}`}
        >
          <Blocks aria-hidden strokeWidth={1.7} className="size-[18px]" />
          <p>Plugin &quot;{pluginId}&quot; has no surface &quot;{surfaceId}&quot; loaded.</p>
          <p>Check that it is installed and enabled under Settings → Plugins.</p>
        </div>
      </div>
    )
  }

  const { Component } = panel
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <PageTopBar trail={trail} />
      <div className="min-h-0 flex-1 overflow-y-auto" data-testid={`plugin-page:${pluginId}:${surfaceId}`}>
        <PluginBoundary pluginId={pluginId}>
          <Component theme={PLUGIN_THEME} />
        </PluginBoundary>
      </div>
    </div>
  )
}
