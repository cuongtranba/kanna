import { APP_NAME } from "#shared/branding.ts"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { KannaMark, WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"

export interface RailBrandProps {
  readonly showDevBadge: boolean
  readonly drawer: boolean
  readonly onCollapse: () => void
  readonly onClose: () => void
}

export function RailBrand({ showDevBadge, drawer, onCollapse, onClose }: RailBrandProps) {
  const label = drawer ? "Close sidebar" : "Collapse sidebar"
  return (
    <div className="mx-1.5 mb-[21px] mt-1 flex shrink-0 items-center gap-[9px] text-21 font-[650] leading-[1.45] tracking-[-0.8px] text-foreground">
      <KannaMark />
      <span className="min-w-0 truncate">{APP_NAME}</span>
      {showDevBadge ? (
        <HoverHint label="Development build">
          <span className="shrink-0 rounded-[7px] border border-pill-border px-1.5 py-0.5 text-xs font-normal tracking-normal text-muted-foreground">DEV</span>
        </HoverHint>
      ) : null}
      <HoverHint label={label}>
        <button
          type="button"
          aria-label={label}
          onClick={drawer ? onClose : onCollapse}
          className="ml-auto flex min-h-[37px] shrink-0 items-center rounded-[9px] p-1 text-rail-text transition-colors duration-150 hover:bg-hover motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
        >
          <WorkspaceIcon name="panel" />
        </button>
      </HoverHint>
    </div>
  )
}
