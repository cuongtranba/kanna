import { afterEach, describe, expect, test } from "vite-plus/test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { startOfflineServer } from "#server/test-helpers/offline-server.ts"

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function makeDistDir() {
  const distDir = await mkdtemp(path.join(tmpdir(), "kanna-http-dist-"))
  const dataDir = await mkdtemp(path.join(tmpdir(), "kanna-http-data-"))
  tempDirs.push(distDir, dataDir)
  await writeFile(path.join(distDir, "index.html"), '<!DOCTYPE html><html><body id="root"></body></html>', "utf8")
  return { distDir, dataDir }
}

describe("/health", () => {
  test("returns 200 with ok:true and the bound port", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({ dataDir, distDir, port: 0, discoverProjects: () => [] })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/health`)
      expect(res.status).toBe(200)
      const body = await res.json() as { ok: boolean; port: number }
      expect(body.ok).toBe(true)
      expect(body.port).toBe(server.port)
    } finally {
      await server.stop()
    }
  })
})

describe("auth gating", () => {
  test("GET /api/* returns 401 json when password is set and request is unauthenticated", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({
      dataDir, distDir, port: 0, password: "secret", discoverProjects: () => [],
    })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/api/projects`)
      expect(res.status).toBe(401)
      expect(res.headers.get("content-type")).toContain("application/json")
    } finally {
      await server.stop()
    }
  })

  test("no auth gating on /health when password is set", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({
      dataDir, distDir, port: 0, password: "secret", discoverProjects: () => [],
    })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/health`)
      expect(res.status).toBe(200)
    } finally {
      await server.stop()
    }
  })

  test("GET /auth/status returns enabled:true when password is set", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({
      dataDir, distDir, port: 0, password: "secret", discoverProjects: () => [],
    })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/auth/status`)
      expect(res.status).toBe(200)
      const body = await res.json() as { enabled: boolean }
      expect(body.enabled).toBe(true)
    } finally {
      await server.stop()
    }
  })

  test("GET /auth/status returns enabled:false when no password", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({
      dataDir, distDir, port: 0, discoverProjects: () => [],
    })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/auth/status`)
      expect(res.status).toBe(200)
      const body = await res.json() as { enabled: boolean; authenticated: boolean }
      expect(body.enabled).toBe(false)
      expect(body.authenticated).toBe(true)
    } finally {
      await server.stop()
    }
  })

  test("POST /auth/logout returns ok when no password set", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({
      dataDir, distDir, port: 0, discoverProjects: () => [],
    })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/auth/logout`, { method: "POST" })
      expect(res.status).toBe(200)
      const body = await res.json() as { ok: boolean }
      expect(body.ok).toBe(true)
    } finally {
      await server.stop()
    }
  })

  test("POST /auth/logout with wrong method returns 405", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({
      dataDir, distDir, port: 0, discoverProjects: () => [],
    })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/auth/logout`, { method: "GET" })
      expect(res.status).toBe(405)
    } finally {
      await server.stop()
    }
  })
})

describe("uploads endpoint", () => {
  test("POST /api/projects/:id/uploads/tus returns 404 for unknown project", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({ dataDir, distDir, port: 0, discoverProjects: () => [] })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/api/projects/nonexistent/uploads/tus`, {
        method: "POST",
        headers: { "Tus-Resumable": "1.0.0", "Upload-Length": "5" },
      })
      expect(res.status).toBe(404)
    } finally {
      await server.stop()
    }
  })

  test("a tus follow-up request for an unknown project returns 404 before any upload lookup", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({ dataDir, distDir, port: 0, discoverProjects: () => [] })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/api/projects/nonexistent/uploads/tus/abc123`, {
        method: "HEAD",
        headers: { "Tus-Resumable": "1.0.0" },
      })
      expect(res.status).toBe(404)
    } finally {
      await server.stop()
    }
  })
})

describe("attachment content endpoint", () => {
  test("GET /api/projects/:id/uploads/:name/content returns 404 for unknown project", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({ dataDir, distDir, port: 0, discoverProjects: () => [] })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/api/projects/nope/uploads/file.txt/content`)
      expect(res.status).toBe(404)
    } finally {
      await server.stop()
    }
  })

  test("PUT /api/projects/:id/uploads/:name/content returns 405", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({ dataDir, distDir, port: 0, discoverProjects: () => [] })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/api/projects/nope/uploads/file.txt/content`, {
        method: "PUT",
      })
      expect(res.status).toBe(405)
    } finally {
      await server.stop()
    }
  })
})

describe("project file content endpoint", () => {
  test("GET /api/projects/:id/files/:path/content returns 404 for unknown project", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({ dataDir, distDir, port: 0, discoverProjects: () => [] })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/api/projects/nope/files/readme.md/content`)
      expect(res.status).toBe(404)
    } finally {
      await server.stop()
    }
  })
})

describe("local file endpoint", () => {
  test("GET /api/local-file without path param returns 400", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({ dataDir, distDir, port: 0, discoverProjects: () => [] })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/api/local-file`)
      expect(res.status).toBe(400)
    } finally {
      await server.stop()
    }
  })

  test("PUT /api/local-file returns 405", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({ dataDir, distDir, port: 0, discoverProjects: () => [] })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/api/local-file`, { method: "PUT" })
      expect(res.status).toBe(405)
    } finally {
      await server.stop()
    }
  })

  test("GET /api/local-file with an existing file returns its content", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const tmpFile = path.join(dataDir, "readme.txt")
    await writeFile(tmpFile, "hello world", "utf8")
    const server = await startOfflineServer({ dataDir, distDir, port: 0, discoverProjects: () => [] })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/api/local-file?path=${encodeURIComponent(tmpFile)}`)
      expect(res.status).toBe(200)
      expect(await res.text()).toBe("hello world")
    } finally {
      await server.stop()
    }
  })
})

describe("WebSocket upgrade", () => {
  test("non-upgrade request to /ws returns 400", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({ dataDir, distDir, port: 0, discoverProjects: () => [] })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/ws`)
      expect(res.status).toBe(400)
    } finally {
      await server.stop()
    }
  })

  test("/ws with origin mismatch when password set returns 403", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({
      dataDir, distDir, port: 0, password: "secret", discoverProjects: () => [],
    })
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}/ws`, {
        headers: { Origin: "http://evil.example.com" },
      })
      expect(res.status).toBe(403)
    } finally {
      await server.stop()
    }
  })
})

describe("POST /api/inbox/proposals/approve", () => {
  const approve = (port: number, headers: Record<string, string>) =>
    fetch(`http://127.0.0.1:${port}/api/inbox/proposals/approve`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ threadId: "t1", proposalId: "p1" }),
    })

  async function signIn(port: number): Promise<string> {
    const response = await fetch(`http://127.0.0.1:${port}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: "secret" }),
    })
    return response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ")
  }

  test("without a session it answers 401 before looking at the body", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({ dataDir, distDir, port: 0, password: "secret", discoverProjects: () => [] })
    try {
      const res = await approve(server.port, { origin: `http://127.0.0.1:${server.port}` })
      expect(res.status).toBe(401)
    } finally {
      await server.stop()
    }
  })

  test("a signed-in session from another origin answers 403, from the same origin reaches the approval and answers 409 for an unknown proposal", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({ dataDir, distDir, port: 0, password: "secret", discoverProjects: () => [] })
    try {
      const cookie = await signIn(server.port)
      expect(cookie).not.toBe("")
      expect((await approve(server.port, { cookie, origin: "http://evil.example.com" })).status).toBe(403)
      expect((await approve(server.port, { cookie })).status).toBe(403)
      expect((await approve(server.port, { cookie, origin: `http://127.0.0.1:${server.port}` })).status).toBe(409)
    } finally {
      await server.stop()
    }
  })

  test("with no password it still refuses a cross-origin request", async () => {
    const { distDir, dataDir } = await makeDistDir()
    const server = await startOfflineServer({ dataDir, distDir, port: 0, discoverProjects: () => [] })
    try {
      expect((await approve(server.port, { origin: "http://evil.example.com" })).status).toBe(403)
      expect((await approve(server.port, { origin: `http://127.0.0.1:${server.port}` })).status).toBe(409)
    } finally {
      await server.stop()
    }
  })
})
