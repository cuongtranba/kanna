import { createContext, useCallback, useContext, type ReactNode } from "react"
import { useInRouterContext, useNavigate } from "react-router-dom"
import { cn } from "#client/lib/utils.ts"
import { DRAWER_OPENER_ATTRIBUTE, isDrawerViewport } from "#client/lib/viewport.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { selectRoomyViewport, useViewportStore } from "#client/stores/viewportStore.ts"
import { NotificationBell } from "#client/components/workspace/NotificationCenter.tsx"
import { WorkspaceIcon, type WorkspaceIconName } from "#client/components/workspace/WorkspaceIcon.tsx"

export interface WorkspaceCrumb {
  readonly label: string
  readonly icon?: WorkspaceIconName
  readonly onSelect?: () => void
}

export interface WorkspaceHeaderProps {
  readonly crumbs: readonly WorkspaceCrumb[]
  readonly context?: ReactNode
  readonly trailing?: ReactNode
  readonly className?: string
}

const HEADER_BUTTON_SURFACE_CLASS =
  "flex min-w-0 items-center gap-[9px] rounded-[9px] p-[7px] transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand"

export const WORKSPACE_HEADER_BUTTON_CLASS = cn(HEADER_BUTTON_SURFACE_CLASS, "max-rail:min-h-11 max-rail:min-w-11 max-rail:justify-center")

const HEADER_CRUMB_BUTTON_CLASS = cn(
  HEADER_BUTTON_SURFACE_CLASS,
  "relative max-rail:after:absolute max-rail:after:left-1/2 max-rail:after:top-1/2 max-rail:after:h-11 max-rail:after:w-full max-rail:after:min-w-11 max-rail:after:-translate-x-1/2 max-rail:after:-translate-y-1/2",
)

const HEADER_ICON_BUTTON_CLASS = cn(
  WORKSPACE_HEADER_BUTTON_CLASS,
  "shrink-0 max-rail:relative max-rail:isolate max-rail:hover:bg-transparent max-rail:focus-visible:outline-none max-rail:before:absolute max-rail:before:inset-1.5 max-rail:before:-z-[1] max-rail:before:rounded-[9px] max-rail:before:transition-colors max-rail:hover:before:bg-hover max-rail:focus-visible:before:outline-2 max-rail:focus-visible:before:outline-brand max-rail:-mx-1.5 max-gallery:overflow-hidden",
)

export const WorkspaceHeaderAccessory = createContext<ReactNode>(null)

export type WorkspaceNavigate = (path: string) => void

const NO_NAVIGATION: WorkspaceNavigate = () => undefined

function RoutedNavigation({ children }: { children: (navigate: WorkspaceNavigate) => ReactNode }) {
  const navigate = useNavigate()
  const go = useCallback((path: string) => {
    navigate(path)
  }, [navigate])
  return children(go)
}

export function WorkspaceNavigation({ children }: { children: (navigate: WorkspaceNavigate) => ReactNode }) {
  const routed = useInRouterContext()
  if (routed) return <RoutedNavigation>{children}</RoutedNavigation>
  return children(NO_NAVIGATION)
}

function openWorkspaceSidebar() {
  const store = useKannaStateStore.getState()
  if (isDrawerViewport(useViewportStore.getState().width)) store.setSidebarOpen(true)
  else store.setSidebarCollapsed(false)
}

function OpenSidebarButton() {
  const railCollapsed = useKannaStateStore((state) => state.sidebarCollapsed)
  return (
    <button
      type="button"
      aria-label="Open sidebar"
      {...{ [DRAWER_OPENER_ATTRIBUTE]: "" }}
      onClick={openWorkspaceSidebar}
      className={cn(HEADER_ICON_BUTTON_CLASS, "max-gallery:-mr-1", railCollapsed ? "flex" : "hidden max-rail:flex")}
    >
      <WorkspaceIcon name="panel" />
    </button>
  )
}

const PARENT_LABEL_FOLDS = "max-[30rem]:[&:not([data-chat-navbar]_*)]:sr-only @max-[23.5rem]:sr-only"
const PLAIN_PARENT_FOLDS = "max-[30rem]:[&:not([data-chat-navbar]_*)]:hidden @max-[23.5rem]:hidden"

function CrumbItem({ crumb, current, iconOnlyWhenNarrow, besideMenu, besideSeparator }: { crumb: WorkspaceCrumb; current: boolean; iconOnlyWhenNarrow: boolean; besideMenu: boolean; besideSeparator: boolean }) {
  const inset = cn(besideMenu && "max-gallery:pl-[5px]", besideSeparator && "pl-0")
  const content = (
    <>
      {crumb.icon ? <WorkspaceIcon name={crumb.icon} className={current ? "@max-[25rem]:hidden" : undefined} /> : null}
      <span data-active-destination={current ? "" : undefined} className={cn("min-w-0 line-clamp-1 break-all text-left", iconOnlyWhenNarrow && PARENT_LABEL_FOLDS)}>{crumb.label}</span>
    </>
  )
  if (!crumb.onSelect) {
    return (
      <span aria-current={current ? "page" : undefined} className={cn("flex min-w-0 items-center gap-[9px] rounded-[9px] p-[7px] max-gallery:overflow-hidden", inset)}>
        {content}
      </span>
    )
  }
  return (
    <button type="button" onClick={crumb.onSelect} aria-current={current ? "page" : undefined} className={cn(HEADER_CRUMB_BUTTON_CLASS, inset, iconOnlyWhenNarrow && "@max-lg:min-w-11 @max-lg:justify-center")}>
      <span className="pointer-events-none flex min-w-0 items-center gap-[9px] max-gallery:-m-[7px] max-gallery:overflow-hidden max-gallery:rounded-[9px] max-gallery:p-[7px]">{content}</span>
    </button>
  )
}

export function WorkspaceHeader({ crumbs, context, trailing, className }: WorkspaceHeaderProps) {
  const accessory = useContext(WorkspaceHeaderAccessory)
  const roomy = useViewportStore(selectRoomyViewport)
  const foldParents = roomy ? "" : "@max-lg:hidden"
  return (
    <header
      className={cn(
        "relative z-[1] flex h-[58px] shrink-0 items-center gap-[9px] px-[22px] text-sm leading-[1.45] text-header-text max-gallery:gap-1 max-roomy:px-3",
        className,
      )}
    >
      <OpenSidebarButton />
      <nav aria-label="Breadcrumb" className="flex items-center gap-[9px] max-gallery:gap-1">
        {crumbs.map((crumb, index) => {
          const plainAfterSeparator = index > 0 && !crumb.onSelect
          const parent = index < crumbs.length - 1
          const yieldsToDestination = roomy && parent && crumb.icon === undefined ? PLAIN_PARENT_FOLDS : ""
          return (
            <span key={`${String(index)}:${crumb.label}`} className={cn("flex items-center", !plainAfterSeparator && "gap-[9px] max-gallery:gap-1", parent ? cn("shrink-0", foldParents, yieldsToDestination) : "min-w-0")}>
              {index > 0 ? <span aria-hidden className={cn("shrink-0", foldParents)}>{plainAfterSeparator ? "/ \u00a0" : "/"}</span> : null}
              <CrumbItem crumb={crumb} current={index === crumbs.length - 1} iconOnlyWhenNarrow={roomy && crumb.icon !== undefined && parent} besideMenu={index === 0} besideSeparator={plainAfterSeparator} />
            </span>
          )
        })}
      </nav>
      {context}
      <div className="ml-auto flex basis-0 grow items-center justify-end gap-[9px] max-gallery:gap-1">
        {trailing}
        {accessory}
      </div>
      <WorkspaceNavigation>
        {(navigate) => (
          <NotificationBell className={cn(HEADER_ICON_BUTTON_CLASS, "max-gallery:-ml-1")} onOpen={navigate} />
        )}
      </WorkspaceNavigation>
    </header>
  )
}
