
import type { QueryFunctionContext } from "@tanstack/react-query"
import type { ChatSnapshot, ShareError } from "#shared/session-share/types.ts"
import type { HttpPort } from "#client/ports/httpPort.ts"
import { httpAdapter } from "#client/adapters/http.adapter.ts"
import { buildRoutePath, HTTP_ROUTES } from "#shared/http-routes.ts"

export interface ShareApiOk {
  ok: true
  snapshot: ChatSnapshot
}

export interface ShareApiErr {
  ok: false
  error: ShareError
}

export type ShareApiResponse = ShareApiOk | ShareApiErr

export const shareQueryKeys = {
  all: ["share"] as const,
  byToken: (token: string) => ["share", token] as const,
}

export async function fetchShareSnapshot(
  token: string,
  options: { signal?: AbortSignal; http?: HttpPort } = {},
): Promise<ShareApiResponse> {
  const http = options.http ?? httpAdapter
  const result = await http.getJson<ShareApiResponse>(
    buildRoutePath(HTTP_ROUTES.shareSnapshot.path, { token }),
    { signal: options.signal },
  )
  return result.data
}

export function shareQueryOptions(token: string, http?: HttpPort) {
  return {
    queryKey: shareQueryKeys.byToken(token),
    queryFn: (ctx: QueryFunctionContext<ReturnType<typeof shareQueryKeys.byToken>>): Promise<ShareApiResponse> =>
      fetchShareSnapshot(token, { signal: ctx.signal, http }),
    staleTime: Infinity,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    retry: 0,
  } as const
}
