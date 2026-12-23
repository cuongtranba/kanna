import { cn } from "#client/lib/utils.ts"

const WORKSPACE_ICON_PATHS = {
  panel: "M3 4h18v16H3zM9 4v16",
  plus: "M5 12h14M12 5v14",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6",
  home: "M3 10l9-7 9 7v10h-6v-6H9v6H3z",
  bolt: "M14 2L4 14h7l-1 8 10-12h-7z",
  pin: "M9 3h10v3l-2 1-1 5 2 4H5l3-4 3-6zM11 16l-2 6",
  chat: "M21 11a9 9 0 1 1-17 4l-1 6 6-2",
  bell: "M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20q2 2 4 0",
  folder: "M2 6V4h7l2 3h11v13H2z",
  send: "M3 4l18 8-18 8 3-8zM6 12h14",
  close: "M6 6l12 12M6 18L18 6",
  gear: "M12 8a4 4 0 1 0 .01 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M12 4a8 8 0 1 0 .01 0",
  wait: "M12 3a9 9 0 1 0 .01 0M12 8v5m0 3v.1",
  run: "M12 3a9 9 0 1 1-9 9M4 8l.1-.2M7 5l.1-.1",
  done: "M12 3a9 9 0 1 0 .01 0M8 12l3 3 5-6",
  sort: "M3 7h12m4 0h2M3 17h4m4 0h10M15 5h4v4h-4zM7 15h4v4H7z",
  cube: "M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10",
  code: "M8 7l-5 5 5 5m8-10 5 5-5 5M14 4l-4 16",
  layers: "M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5",
  star: "M12 2v20M2 12h20M5 5l14 14M5 19L19 5M8 3l8 18M3 8l18 8M3 16l18-8M8 21l8-18",
} as const

export type WorkspaceIconName = keyof typeof WORKSPACE_ICON_PATHS

export function WorkspaceIcon({ name, className }: { readonly name: WorkspaceIconName; readonly className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={cn("size-[18px] shrink-0", className)}>
      <path d={WORKSPACE_ICON_PATHS[name]} />
    </svg>
  )
}

export function KannaMark({ className }: { readonly className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className={cn("size-[31px] shrink-0", className)}>
      <path className="fill-petal-1" d="M3 3q12 0 12 13T3 29z" />
      <path className="fill-petal-2" d="M12 16Q12 1 30 2 28 16 12 16" />
      <path className="fill-petal-3" d="M12 15Q27 13 30 30 12 30 12 15" />
    </svg>
  )
}
