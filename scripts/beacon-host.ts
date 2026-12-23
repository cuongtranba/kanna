import { createHash } from "node:crypto"
import { mkdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { BEACON_SOCKET_ROUTE } from "#shared/beacon-protocol.ts"
import type { BeaconOs, BeaconRequest } from "#shared/beacon-protocol.ts"
import { DEFAULT_BEACON_SCOPE, type BeaconScope } from "#shared/beacon-scope.ts"
import type { BeaconLiveState } from "#shared/beacon-status.ts"
import { toError } from "#shared/errors.ts"
import { SHA256SUMS_ASSET } from "#shared/release-sums.ts"
import { AppSettingsManager } from "#server/app-settings.ts"
import { createBeaconPairingStore } from "#server/beacon-pairing.ts"
import { buildBeaconAwareWebsocket, createBeaconServices } from "#server/beacon-services.ts"
import { createBeaconTransferHandler } from "#server/beacon-transfer-http.adapter.ts"
import type { TransferTicketSpec } from "#server/beacon-transfer-tickets.ts"
import { dispatchBeaconRequest } from "#server/kanna-mcp-beacon.ts"
import type { SocketState } from "#server/ws-router-utils.ts"

const STATE_TIMEOUT_MS = 60_000
const WINDOWS_PATH = ["", "\\Wbem", "\\WindowsPowerShell\\v1.0"].map((dir) => `${process.env.SystemRoot}\\System32${dir}`).join(";")

export const PATH_WITHOUT_BUN = process.platform === "win32" ? WINDOWS_PATH : "/usr/bin:/bin"

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex")
}

const running = new Set<Bun.Subprocess>()

export function stopBeacons(): void {
  for (const child of running) child.kill("SIGKILL")
}

export function startBeacon(binary: string, args: readonly string[], home: string, env: Record<string, string> = {}) {
  mkdirSync(home, { recursive: true })
  const inherited = Object.entries(process.env).filter(([name]) => !/^(PATH|KANNA_.*|BUN_.*)$/i.test(name))
  const child = Bun.spawn([binary, ...args], {
    cwd: home,
    env: { ...Object.fromEntries(inherited), PATH: PATH_WITHOUT_BUN, KANNA_BEACON_HOME: home, ...env },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  })
  running.add(child)
  void child.exited.then(() => running.delete(child))
  const output = Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  return { child, finished: output.then(([stdout, stderr, code]) => ({ stdout: stdout.trim(), stderr: stderr.trim(), code })) }
}

export async function startBeaconHost(dir: string) {
  mkdirSync(dir, { recursive: true })
  const appSettings = new AppSettingsManager(join(dir, "settings.json"))
  await appSettings.initialize()
  const { registry, connection, stop } = createBeaconServices({ appSettings })
  const pairing = createBeaconPairingStore()
  const transfer = createBeaconTransferHandler(registry.transfer.tickets)
  const release = new Map<string, Uint8Array<ArrayBuffer>>()

  async function pair(request: Request): Promise<Response> {
    const { code, label, publicKey, os }: { code: string; label: string; publicKey: string; os: BeaconOs } = await request.json()
    const redeemed = pairing.redeem(code)
    if (!redeemed.ok) return Response.json({ ok: false, error: redeemed.reason }, { status: 400 })
    const created = await appSettings.createBeaconFromPairing({ label, publicKey, os })
    return Response.json({ ok: true, beaconId: created.id })
  }

  const server = Bun.serve<SocketState>({
    port: 0,
    hostname: "127.0.0.1",
    fetch(request, socketServer) {
      const url = new URL(request.url)
      if (url.pathname === BEACON_SOCKET_ROUTE) {
        return socketServer.upgrade(request, { data: { kind: "beacon" } }) ? undefined : new Response(null, { status: 400 })
      }
      if (url.pathname === "/beacon/pair") return pair(request)
      if (url.pathname.startsWith("/beacon/transfer")) return transfer(request, url)
      const file = release.get(url.pathname.split("/").at(-1) ?? "")
      return file === undefined ? new Response(null, { status: 404 }) : new Response(file)
    },
    websocket: buildBeaconAwareWebsocket({ handleOpen() {}, handleMessage() {}, handleClose() {} }, connection),
  })
  const url = `http://127.0.0.1:${String(server.port)}`

  function until(what: string, ready: (live: BeaconLiveState | undefined) => boolean, id: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const check = () => {
        if (!ready(registry.live().find((live) => live.beaconId === id && live.online))) return
        clearTimeout(timer)
        unsubscribe()
        resolve()
      }
      const timer = setTimeout(() => {
        unsubscribe()
        reject(new Error(`beacon ${id} was not ${what} within ${STATE_TIMEOUT_MS} ms`))
      }, STATE_TIMEOUT_MS)
      const unsubscribe = registry.subscribe(check)
      check()
    })
  }

  return {
    url,
    newestBeaconId: () => appSettings.getSnapshot().customBeacons.at(-1)?.id ?? "",
    mintCode: () => pairing.mint().code,
    grant: (id: string, scope: Partial<BeaconScope>) =>
      appSettings.writePatch({ customBeacons: { setScope: { id, scope: { ...DEFAULT_BEACON_SCOPE, ...scope } } } }),
    forget: (id: string) => appSettings.writePatch({ customBeacons: { delete: { id } } }),
    online: (id: string, version?: string) =>
      until("online", (live) => live !== undefined && (version === undefined || live.beaconVersion === version), id),
    offline: (id: string) => until("offline", (live) => live === undefined, id),
    async request(id: string, request: BeaconRequest) {
      try {
        return await dispatchBeaconRequest(registry, id, request, { timeoutMs: STATE_TIMEOUT_MS })
      } catch (error) {
        throw new Error(`beacon ${request.op}: ${toError(error).message}`, { cause: error })
      }
    },
    mintTicket: (spec: Omit<TransferTicketSpec, "chatId" | "workspacePath" | "overwrite">) =>
      registry.transfer.tickets.mint({ ...spec, chatId: "verify", workspacePath: spec.kannaPath, overwrite: false }).token,
    publish(asset: string, path: string) {
      const bytes = readFileSync(path)
      release.set(asset, bytes)
      release.set(SHA256SUMS_ASSET, Buffer.from(`${sha256(bytes)}  ${asset}\n`))
    },
    async stop() {
      stop()
      await server.stop(true)
      appSettings.dispose()
    },
  }
}

export type BeaconHost = Awaited<ReturnType<typeof startBeaconHost>>
