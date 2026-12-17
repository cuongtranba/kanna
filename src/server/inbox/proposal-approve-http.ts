import { isJsonObject, type JsonValue } from "#shared/json.ts"
import { HTTP_ROUTES } from "#shared/http-routes.ts"
import type { InboxActions } from "#server/ws-router-inbox.ts"

const ROUTE = HTTP_ROUTES.inboxProposalApprove

function jsonError(status: number, error: string): Response {
  return Response.json({ error }, { status })
}

async function readIds(req: Request): Promise<{ threadId: string; proposalId: string } | null> {
  let body: JsonValue
  try {
    body = await req.json()
  } catch {
    return null
  }
  if (!isJsonObject(body)) return null
  const { threadId, proposalId } = body
  if (typeof threadId !== "string" || threadId.length === 0) return null
  if (typeof proposalId !== "string" || proposalId.length === 0) return null
  return { threadId, proposalId }
}

export async function handleProposalApproveRequest(
  req: Request,
  url: URL,
  approveProposal: InboxActions["approveProposal"],
): Promise<Response | null> {
  if (url.pathname !== ROUTE.path) return null
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } })
  const ids = await readIds(req)
  if (ids === null) return jsonError(400, "threadId and proposalId are required")
  const sent = await approveProposal(ids.threadId, ids.proposalId)
  if (!sent.ok) return jsonError(409, sent.error)
  return Response.json({ outboundId: sent.outboundId })
}
