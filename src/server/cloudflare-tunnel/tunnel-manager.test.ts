import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, test, vi } from "vite-plus/test"
import { TunnelManager, type SpawnFn, type ChildHandle } from "#server/cloudflare-tunnel/tunnel-manager.adapter.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"
import type { CloudflareTunnelEvent } from "#server/cloudflare-tunnel/events.ts"

interface FakeChild extends ChildHandle {
  emitStdout: (chunk: string) => void
  emitExit: (code: number) => void
}

function fakeChild(): FakeChild {
  const stdoutListeners: Array<(c: string) => void> = []
  const exitListeners: Array<(c: number) => void> = []
  let killed = false
  const child: FakeChild = {
    pid: 9999,
    kill: () => { killed = true; for (const l of exitListeners) l(0) },
    onStdout: (l: (chunk: string) => void) => { stdoutListeners.push(l) },
    onStderr: () => {},
    onExit: (l: (code: number) => void) => { exitListeners.push(l) },
    onSpawnError: () => {},
    isKilled: () => killed,
    emitStdout: (chunk: string) => { for (const l of stdoutListeners) l(chunk) },
    emitExit: (code: number) => { for (const l of exitListeners) l(code) },
  }
  return child
}

describe("TunnelManager", () => {
  test("spawns cloudflared with --url and parses tunnel URL from stdout", async () => {
    const child = fakeChild()
    const spawn: SpawnFn = vi.fn(() => child)
    const events: CloudflareTunnelEvent[] = []
    const mgr = new TunnelManager({
      spawn,
      cloudflaredPath: "cloudflared",
      onEvent: (e: CloudflareTunnelEvent) => events.push(e),
      waitUntilReachable: async () => {},
    })

    const tunnelId = await mgr.start({ chatId: "c1", port: 5173, sourcePid: 100 })

    expect(spawn).toHaveBeenCalledWith("cloudflared", ["tunnel", "--url", "http://localhost:5173"])
    child.emitStdout("INF Your quick Tunnel has been created! Visit https://abc-def.trycloudflare.com\n")
    await new Promise((r) => setTimeout(r, 0))

    const active = events.find((e) => e.kind === "tunnel_active")
    expect(active).toBeDefined()
    if (active && active.kind === "tunnel_active") {
      expect(active.tunnelId).toBe(tunnelId)
      expect(active.url).toBe("https://abc-def.trycloudflare.com")
    }
  })

  test("reuses existing tunnel when same port requested twice", async () => {
    const child = fakeChild()
    const spawn = vi.fn(() => child)
    const mgr = new TunnelManager({ spawn, cloudflaredPath: "cloudflared", onEvent: () => {} })

    const a = await mgr.start({ chatId: "c1", port: 5173, sourcePid: 100 })
    const b = await mgr.start({ chatId: "c1", port: 5173, sourcePid: 100 })
    expect(a).toBe(b)
    expect(spawn).toHaveBeenCalledTimes(1)
  })

  test("a missing cloudflared binary fails the tunnel and frees its port", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kanna-tunnel-missing-"))
    const cloudflaredPath = join(dir, "cloudflared")
    try {
      const events: CloudflareTunnelEvent[] = []
      const mgr = new TunnelManager({ cloudflaredPath, onEvent: (e) => events.push(e) })

      const first = await mgr.start({ chatId: "c1", port: 5173, sourcePid: null })
      await waitFor(() => events.length === 1, 2000, "failure of the first tunnel")
      const second = await mgr.start({ chatId: "c1", port: 5173, sourcePid: null })
      await waitFor(() => events.length === 2, 2000, "failure of the second tunnel")

      expect(second).not.toBe(first)
      expect(events).toMatchObject([
        { kind: "tunnel_failed", chatId: "c1", tunnelId: first, error: expect.stringContaining(cloudflaredPath) },
        { kind: "tunnel_failed", chatId: "c1", tunnelId: second, error: expect.stringContaining(cloudflaredPath) },
      ])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test("a corrupt cloudflared binary fails the tunnel instead of rejecting start", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kanna-tunnel-corrupt-"))
    const cloudflaredPath = join(dir, "cloudflared")
    try {
      await writeFile(cloudflaredPath, "\u0001\u0002not a program", { mode: 0o755 })
      const events: CloudflareTunnelEvent[] = []
      const mgr = new TunnelManager({ cloudflaredPath, onEvent: (e) => events.push(e) })

      const tunnelId = await mgr.start({ chatId: "c1", port: 5173, sourcePid: null })
      await waitFor(() => events.length === 1, 2000, "failure of the tunnel")

      expect(events).toMatchObject([{ kind: "tunnel_failed", chatId: "c1", tunnelId }])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test("stop() kills child and emits tunnel_stopped reason=user", async () => {
    const child = fakeChild()
    const spawn = vi.fn(() => child)
    const events: CloudflareTunnelEvent[] = []
    const mgr = new TunnelManager({
      spawn,
      cloudflaredPath: "cloudflared",
      onEvent: (e: CloudflareTunnelEvent) => events.push(e),
    })

    const id = await mgr.start({ chatId: "c1", port: 5173, sourcePid: 100 })
    await mgr.stop(id, "user")

    expect(child.isKilled()).toBe(true)
    const stopped = events.find((e) => e.kind === "tunnel_stopped")
    expect(stopped).toBeDefined()
    if (stopped && stopped.kind === "tunnel_stopped") {
      expect(stopped.reason).toBe("user")
    }
  })

  test("emits tunnel_failed when child exits non-zero before URL parsed", async () => {
    const child = fakeChild()
    const spawn = vi.fn(() => child)
    const events: CloudflareTunnelEvent[] = []
    const mgr = new TunnelManager({
      spawn,
      cloudflaredPath: "cloudflared",
      onEvent: (e: CloudflareTunnelEvent) => events.push(e),
    })
    await mgr.start({ chatId: "c1", port: 5173, sourcePid: 100 })
    child.emitExit(1)
    expect(events.some((e) => e.kind === "tunnel_failed")).toBe(true)
  })

  test("announces the tunnel only once its URL is reachable", async () => {
    const child = fakeChild()
    const reachable = Promise.withResolvers<void>()
    const probed: string[] = []
    const events: CloudflareTunnelEvent[] = []
    const mgr = new TunnelManager({
      spawn: () => child,
      cloudflaredPath: "cloudflared",
      onEvent: (e: CloudflareTunnelEvent) => events.push(e),
      waitUntilReachable: (url) => {
        probed.push(url)
        return reachable.promise
      },
    })

    await mgr.start({ chatId: "c1", port: 5173, sourcePid: 100 })
    child.emitStdout("https://abc-def.trycloudflare.com\n")
    await waitFor(() => probed.length === 1, 2000, "reachability probe")
    expect(events.some((e) => e.kind === "tunnel_active")).toBe(false)

    reachable.resolve()
    await waitFor(() => events.some((e) => e.kind === "tunnel_active"), 2000, "tunnel_active event")

    const active = events.find((e) => e.kind === "tunnel_active")
    expect(active?.kind === "tunnel_active" ? active.url : null).toBe("https://abc-def.trycloudflare.com")
  })

  test("stopping while waiting for reachability never announces the tunnel", async () => {
    const child = fakeChild()
    const reachable = Promise.withResolvers<void>()
    const signals: AbortSignal[] = []
    const events: CloudflareTunnelEvent[] = []
    const mgr = new TunnelManager({
      spawn: () => child,
      cloudflaredPath: "cloudflared",
      onEvent: (e: CloudflareTunnelEvent) => events.push(e),
      waitUntilReachable: (_url, signal) => {
        signals.push(signal)
        return reachable.promise
      },
    })

    const id = await mgr.start({ chatId: "c1", port: 5173, sourcePid: 100 })
    child.emitStdout("https://abc-def.trycloudflare.com\n")
    await mgr.stop(id, "user")
    reachable.resolve()
    await reachable.promise

    expect(events.some((e) => e.kind === "tunnel_active")).toBe(false)
    expect(signals[0]?.aborted).toBe(true)
  })
})
