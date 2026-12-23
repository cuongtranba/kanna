import { Blocks, ChartNoAxesColumn, ListTodo, LayoutDashboard, type LucideIcon } from "lucide-react"
import { railButtonClass } from "#client/app/rail/railButton.ts"
import type { PluginSidebarItem } from "#client/plugins/contributionRegistry.ts"

const PLUGIN_SIDEBAR_ICONS: Record<string, LucideIcon> = {
  Blocks,
  ChartNoAxesColumn,
  LayoutDashboard,
  ListTodo,
}

function resolvePluginIcon(name: string): LucideIcon {
  return PLUGIN_SIDEBAR_ICONS[name] ?? Blocks
}

function itemKey(item: PluginSidebarItem): string {
  return `${item.pluginId}:${item.id}`
}

export interface PluginSidebarItemsProps {
  readonly items: readonly PluginSidebarItem[]
  readonly selectedKey?: string | null
  readonly onSelect?: (item: PluginSidebarItem) => void
}

export function PluginSidebarItems({ items, selectedKey, onSelect }: PluginSidebarItemsProps) {
  if (items.length === 0) return null

  return (
    <ul className="flex flex-col gap-[3px]" data-testid="plugin-sidebar-items">
      {items.map((item) => {
        const Icon = resolvePluginIcon(item.icon)
        const key = itemKey(item)
        const selected = key === selectedKey
        return (
          <li key={key}>
            <button
              type="button"
              data-testid={`plugin-sidebar-item:${key}`}
              disabled={!onSelect}
              aria-current={selected ? "page" : undefined}
              onClick={onSelect ? () => onSelect(item) : undefined}
              className={railButtonClass(selected, "disabled:pointer-events-none disabled:opacity-50")}
            >
              <Icon className="size-[18px] shrink-0" strokeWidth={1.7} aria-hidden />
              <span className="min-w-0 flex-1 truncate">{item.title}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
