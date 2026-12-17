import { GitBranch } from "lucide-react"

export function RepositoryStatusLabel({ status }: { status: "unknown" | "no_repo" }) {
  return (
    <span className="flex min-w-0 items-center gap-1 px-1.5 py-1 text-sm text-muted-foreground" data-repository-state={status}>
      <GitBranch aria-hidden className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{status === "no_repo" ? "Not a git repository" : "Checking repository…"}</span>
    </span>
  )
}
