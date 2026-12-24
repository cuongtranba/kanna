import { EventEmitter } from "node:events"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { bin as cloudflaredBin, use as useCloudflaredBin } from "cloudflared"
import { describe, expect, test } from "vite-plus/test"
import { ensureCloudflaredInstalled, logShareDetails, renderTerminalQr, startShareTunnel } from "#server/share.ts"

describe("ensureCloudflaredInstalled", () => {
  test("returns immediately when the binary already exists", async () => {
    const installCalls: string[] = []

    const result = await ensureCloudflaredInstalled({
      cloudflaredBin: "/tmp/cloudflared",
      existsSync: () => true,
      installCloudflared: async (to) => {
        installCalls.push(to)
        return to
      },
    })

    expect(result).toBe("/tmp/cloudflared")
    expect(installCalls).toEqual([])
  })

  test("installs the binary on demand when it is missing", async () => {
    const installCalls: string[] = []
    const logLines: string[] = []

    const result = await ensureCloudflaredInstalled({
      cloudflaredBin: "/tmp/cloudflared",
      existsSync: () => false,
      installCloudflared: async (to) => {
        installCalls.push(to)
        return to
      },
      log: (message) => {
        logLines.push(message)
      },
    })

    expect(result).toBe("/tmp/cloudflared")
    expect(installCalls).toEqual(["/tmp/cloudflared"])
    expect(logLines).toEqual(["installing cloudflared binary"])
  })
})

describe("startShareTunnel", () => {
  test("starts a quick tunnel after ensuring the binary exists", async () => {
    const installCalls: string[] = []
    const quickTunnelUrls: string[] = []
    let stopCalls = 0

    const shareTunnel = await startShareTunnel("http://localhost:3333", "quick", {
      cloudflaredBin: "/tmp/cloudflared",
      existsSync: () => false,
      installCloudflared: async (to) => {
        installCalls.push(to)
        return to
      },
      createQuickTunnel: (localUrl) => {
        quickTunnelUrls.push(localUrl)
        return {
          once(event: "url" | "connected" | "error" | "exit", listener: ((url: string) => void) | (() => void) | ((error: Error) => void) | ((code: number | null, signal: NodeJS.Signals | null) => void)) {
            if (event === "url") {
              queueMicrotask(() => (listener as (url: string) => void)("https://kanna.trycloudflare.com"))
            }
            return this
          },
          off(_event: "url" | "connected" | "error" | "exit", _listener: ((url: string) => void) | (() => void) | ((error: Error) => void) | ((code: number | null, signal: NodeJS.Signals | null) => void)) {
            return this
          },
          stop() {
            stopCalls += 1
            return true
          },
        }
      },
    })

    expect(installCalls).toEqual(["/tmp/cloudflared"])
    expect(quickTunnelUrls).toEqual(["http://localhost:3333"])
    expect(shareTunnel.publicUrl).toBe("https://kanna.trycloudflare.com")
    shareTunnel.stop()
    expect(stopCalls).toBe(1)
  })

  test("starts a named tunnel with token and accepts missing hostname discovery", async () => {
    const installCalls: string[] = []
    const namedTunnelCalls: Array<{ token: string; localUrl: string }> = []
    let stopCalls = 0

    const shareTunnel = await startShareTunnel("http://localhost:3333", { kind: "token", token: "secret-token" }, {
      cloudflaredBin: "/tmp/cloudflared",
      existsSync: () => false,
      installCloudflared: async (to: string) => {
        installCalls.push(to)
        return to
      },
      createNamedTunnel: (token: string, localUrl: string) => {
        namedTunnelCalls.push({ token, localUrl })
        return {
          once(event: "url" | "connected" | "error" | "exit", listener: ((url: string) => void) | (() => void) | ((error: Error) => void) | ((code: number | null, signal: NodeJS.Signals | null) => void)) {
            if (event === "connected") {
              queueMicrotask(() => (listener as () => void)())
            }
            return this
          },
          off(_event: "url" | "connected" | "error" | "exit", _listener: ((url: string) => void) | (() => void) | ((error: Error) => void) | ((code: number | null, signal: NodeJS.Signals | null) => void)) {
            return this
          },
          stop() {
            stopCalls += 1
            return true
          },
        }
      },
    })

    expect(installCalls).toEqual(["/tmp/cloudflared"])
    expect(namedTunnelCalls).toEqual([{ token: "secret-token", localUrl: "http://localhost:3333" }])
    expect(shareTunnel.publicUrl).toBeNull()
    shareTunnel.stop()
    expect(stopCalls).toBe(1)
  })

  test("normalizes a discovered named tunnel hostname into https", async () => {
    const shareTunnel = await startShareTunnel("http://localhost:3333", { kind: "token", token: "secret-token" }, {
      cloudflaredBin: "/tmp/cloudflared",
      existsSync: () => true,
      createNamedTunnel: () => ({
        once(event: "url" | "connected" | "error" | "exit", listener: ((url: string) => void) | (() => void) | ((error: Error) => void) | ((code: number | null, signal: NodeJS.Signals | null) => void)) {
          if (event === "url") {
            queueMicrotask(() => (listener as (url: string) => void)("app.example.com"))
          }
          return this
        },
        off(_event: "url" | "connected" | "error" | "exit", _listener: ((url: string) => void) | (() => void) | ((error: Error) => void) | ((code: number | null, signal: NodeJS.Signals | null) => void)) {
          return this
        },
        stop() {
          return true
        },
      }),
    })

    expect(shareTunnel.publicUrl).toBe("https://app.example.com")
  })
})

test("a quick tunnel that exits before it has a public URL rejects instead of waiting forever", async () => {
  await expect(startShareTunnel("http://localhost:3333", "quick", {
    cloudflaredBin: "/tmp/cloudflared",
    existsSync: () => true,
    createQuickTunnel: () => {
      const tunnel = Object.assign(new EventEmitter(), { stop: () => true })
      queueMicrotask(() => tunnel.emit("exit", 1, null))
      return tunnel
    },
  })).rejects.toThrow("exited before a public URL was ready (code: 1")
})

test("a quick tunnel that fails to spawn rejects with the spawn error", async () => {
  await expect(startShareTunnel("http://localhost:3333", "quick", {
    cloudflaredBin: "/tmp/cloudflared",
    existsSync: () => true,
    createQuickTunnel: () => {
      const tunnel = Object.assign(new EventEmitter(), { stop: () => true })
      queueMicrotask(() => tunnel.emit("error", new Error("spawn cloudflared ENOENT")))
      return tunnel
    },
  })).rejects.toThrow("spawn cloudflared ENOENT")
})

test("a named tunnel gets its token without showing it in the process list or keeping it in Kanna's environment", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "kanna-cloudflared-"))
  const fakeBin = path.join(dir, "cloudflared")
  const seenFile = path.join(dir, "seen")
  writeFileSync(fakeBin, [
    "#!/bin/sh",
    `printf '%s\\n%s\\n' "$*" "$TUNNEL_TOKEN" > '${seenFile}'`,
    "echo 'Registered tunnel connection connIndex=0 connection=11111111-1111-4111-8111-111111111111 ip=127.0.0.1 location=sgn01'",
    "exec sleep 30",
  ].join("\n"), { mode: 0o755 })
  const originalBin = cloudflaredBin
  useCloudflaredBin(fakeBin)
  try {
    const tunnel = await startShareTunnel("http://localhost:3333", { kind: "token", token: "secret-token" }, { cloudflaredBin: fakeBin })
    tunnel.stop()

    expect(readFileSync(seenFile, "utf8")).toBe("tunnel run --url http://localhost:3333\nsecret-token\n")
    expect(process.env.TUNNEL_TOKEN).toBeUndefined()
  } finally {
    useCloudflaredBin(originalBin)
    rmSync(dir, { recursive: true, force: true })
  }
})

describe("logShareDetails", () => {
  test("prints qr, public url, and local url in the expected order", async () => {
    const logLines: string[] = []

    await logShareDetails(
      (message) => {
        logLines.push(message)
      },
      "https://kanna.trycloudflare.com",
      "http://localhost:3333",
      async (url) => `[qr:${url}]\n`,
    )

    expect(logLines).toEqual([
      "QR Code:",
      "[qr:https://kanna.trycloudflare.com]",
      "",
      "Public URL:",
      "https://kanna.trycloudflare.com",
      "",
      "Local URL:",
      "http://localhost:3333",
    ])
  })
})

describe("renderTerminalQr", () => {
  test("renders each url as its own ANSI qr code", async () => {
    const result = await renderTerminalQr("https://kanna.trycloudflare.com")

    expect(result).toContain("\x1b[47m")
    expect(result).not.toBe(await renderTerminalQr("https://other.trycloudflare.com"))
  })
})
