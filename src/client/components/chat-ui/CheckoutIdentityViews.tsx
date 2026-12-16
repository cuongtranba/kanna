import { FolderGit2 } from "lucide-react"
import type { CheckoutIdentity } from "../../lib/checkoutOwner"

export function CheckoutLoading() {
  return (
    <div className="flex h-full min-h-0 items-center justify-center border-l border-border bg-background px-6 text-center md:min-w-[370px]">
      <p role="status" className="text-sm text-muted-foreground">Loading this session's checkout…</p>
    </div>
  )
}

export function ChangesWithoutSession() {
  return (
    <div className="flex h-full min-h-0 items-center justify-center border-l border-border bg-background px-6 text-center md:min-w-[370px]">
      <p role="status" className="text-sm text-muted-foreground">Open a session to review its changes.</p>
    </div>
  )
}

export function CheckoutLabel({ checkout }: { checkout: CheckoutIdentity }) {
  return (
    <p data-checkout-label className="flex min-w-0 shrink-0 items-center gap-1.5 border-b border-border px-3 py-1.5 text-xs text-muted-foreground">
      <FolderGit2 aria-hidden className="size-3.5 shrink-0" />
      <span className="min-w-0 truncate">
        <span className="font-medium text-foreground">{checkout.repoLabel}</span>
        {" · "}
        {checkout.worktreeName === null ? "main checkout" : `worktree ${checkout.worktreeName}`}
      </span>
    </p>
  )
}
