import { useQuery } from "@tanstack/react-query"
import { useParams } from "react-router-dom"
import type { ShareError } from "#shared/session-share/types.ts"
import { shareQueryOptions } from "#client/api/share.ts"
import type { HttpPort } from "#client/ports/httpPort.ts"
import { ShareViewPage } from "#client/app/share-view/ShareViewPage.tsx"
import { errorMessage } from "#shared/errors.ts"

function errorTitle(error: ShareError): string {
  switch (error.kind) {
    case "not_found": return "Share not found"
    case "revoked": return "Share revoked"
    case "expired": return "Share expired"
    case "snapshot_read_failed": return "Share temporarily unavailable"
    default: return "Share error"
  }
}

function shareErrorMessage(error: ShareError): string {
  switch (error.kind) {
    case "not_found": return "This share link does not exist."
    case "revoked": return "The owner has revoked this share."
    case "expired": return `This share expired on ${new Date(error.expiredAt).toISOString()}.`
    case "snapshot_read_failed": return "Try again later."
    default: return "Unexpected error."
  }
}

const SHARE_STATE_CLASS = "mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-2 px-6 text-center"

function ShareErrorView({ error }: { error: ShareError }) {
  return (
    <main className={SHARE_STATE_CLASS} data-state="error">
      <h1 className="text-lg font-semibold text-foreground text-balance">{errorTitle(error)}</h1>
      <p className="text-sm text-muted-foreground text-pretty">{shareErrorMessage(error)}</p>
    </main>
  )
}

function SharePageInner({ token, http }: { token: string; http?: HttpPort }) {
  const query = useQuery(shareQueryOptions(token, http))

  if (query.isPending || !query.isFetchedAfterMount) {
    return (
      <main className={SHARE_STATE_CLASS} data-state="loading">
        <p className="text-sm text-muted-foreground">Loading shared session…</p>
      </main>
    )
  }
  if (query.isError) {
    return <ShareErrorView error={{ kind: "snapshot_read_failed", message: errorMessage(query.error) }} />
  }
  if (!query.data.ok) return <ShareErrorView error={query.data.error} />
  return <ShareViewPage snapshot={query.data.snapshot} />
}

export function SharePage({ http }: { http?: HttpPort }) {
  const params = useParams<{ token: string }>()
  const token = params.token ?? ""
  return <SharePageInner key={token} token={token} http={http} />
}
