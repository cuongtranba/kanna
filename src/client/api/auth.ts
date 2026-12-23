
import type { HttpPort } from "#client/ports/httpPort.ts"
import { httpAdapter } from "#client/adapters/http.adapter.ts"
import { HTTP_ROUTES } from "#shared/http-routes.ts"

export interface AuthStatusResponse {
  enabled: boolean
  authenticated: boolean
}

export interface AuthLoginArgs {
  password: string
  next?: string
}

export interface AuthLoginResponse {
  ok: boolean
}

export type AuthLoginOutcome = "ok" | "rejected" | "throttled"

const TOO_MANY_REQUESTS = 429

export type AuthStatusResult =
  | { kind: "ok"; status: Partial<AuthStatusResponse> }
  | { kind: "retry" }

export async function fetchAuthStatus(
  signal?: AbortSignal,
  http: HttpPort = httpAdapter,
): Promise<AuthStatusResult> {
  try {
    const result = await http.getJson<Partial<AuthStatusResponse> | null>(HTTP_ROUTES.authStatus.path, {
      cache: "no-store",
      signal,
    })
    if (!result.ok || result.data === null) return { kind: "retry" }
    return { kind: "ok", status: result.data }
  } catch {
    return { kind: "retry" }
  }
}

export async function postAuthLogin(
  args: AuthLoginArgs,
  http: HttpPort = httpAdapter,
): Promise<AuthLoginOutcome> {
  const body: Record<string, string> = { password: args.password }
  if (args.next) body.next = args.next
  const result = await http.postJson<AuthLoginResponse>(HTTP_ROUTES.authLogin.path, body)
  if (result.ok) return "ok"
  return result.status === TOO_MANY_REQUESTS ? "throttled" : "rejected"
}

export async function postAuthLogout(http: HttpPort = httpAdapter): Promise<void> {
  await http.postJson<null>(HTTP_ROUTES.authLogout.path, {})
}
