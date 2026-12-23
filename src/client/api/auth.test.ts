
import { describe, expect, test } from "vite-plus/test"
import { fetchAuthStatus, postAuthLogin, postAuthLogout } from "#client/api/auth.ts"
import { makeFakeHttpPort } from "#client/adapters/testing/makeFakePorts.ts"
import type { HttpPort } from "#client/ports/httpPort.ts"

describe("fetchAuthStatus", () => {
  test("returns payload when response is ok", async () => {
    const http = makeFakeHttpPort()
    http.routes.push({
      method: "GET",
      url: "/auth/status",
      response: { ok: true, status: 200, body: { enabled: true, authenticated: false } },
    })
    const result = await fetchAuthStatus(undefined, http)
    expect(result).toEqual({ kind: "ok", status: { enabled: true, authenticated: false } })
  })

  test("asks for a retry when response is not ok", async () => {
    const http = makeFakeHttpPort()
    http.routes.push({
      method: "GET",
      url: "/auth/status",
      response: { ok: false, status: 503, body: null },
    })
    const result = await fetchAuthStatus(undefined, http)
    expect(result).toEqual({ kind: "retry" })
  })

  test("asks for a retry when the server cannot be reached", async () => {
    const http = makeFakeHttpPort()
    const result = await fetchAuthStatus(undefined, http)
    expect(result).toEqual({ kind: "retry" })
  })

  test("calls GET /auth/status with no-store cache", async () => {
    const fake = makeFakeHttpPort()
    fake.routes.push({ method: "GET", url: "/auth/status", response: { ok: true, status: 200, body: {} } })
    const cacheModes: Array<RequestCache | undefined> = []
    const http: HttpPort = {
      ...fake,
      getJson: (url, options) => {
        cacheModes.push(options?.cache)
        return fake.getJson(url, options)
      },
    }
    await fetchAuthStatus(undefined, http)
    expect(fake.calls).toEqual([{ method: "GET", url: "/auth/status" }])
    expect(cacheModes).toEqual(["no-store"])
  })
})

describe("postAuthLogin", () => {
  test("reports a successful login", async () => {
    const http = makeFakeHttpPort()
    http.routes.push({ method: "POST", url: "/auth/login", response: { ok: true, status: 200, body: { ok: true } } })
    const result = await postAuthLogin({ password: "secret" }, http)
    expect(result).toBe("ok")
  })

  test("reports a wrong password as rejected", async () => {
    const http = makeFakeHttpPort()
    http.routes.push({ method: "POST", url: "/auth/login", response: { ok: false, status: 401, body: null } })
    const result = await postAuthLogin({ password: "wrong" }, http)
    expect(result).toBe("rejected")
  })

  test("reports a throttled login as throttled, not as a wrong password", async () => {
    const http = makeFakeHttpPort()
    http.routes.push({ method: "POST", url: "/auth/login", response: { ok: false, status: 429, body: null } })
    const result = await postAuthLogin({ password: "secret" }, http)
    expect(result).toBe("throttled")
  })
})

describe("postAuthLogout", () => {
  test("calls POST /auth/logout", async () => {
    const http = makeFakeHttpPort()
    http.routes.push({ method: "POST", url: "/auth/logout", response: { ok: true, status: 200, body: null } })
    await postAuthLogout(http)
    expect(http.calls[0]).toEqual({ method: "POST", url: "/auth/logout" })
  })
})
