import { deepEqual, equal, match, notEqual, rejects } from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { toError } from "#shared/errors.ts"
import pkg from "#package.json"
import { assetFor, OUT_DIR, selectTargets, type BeaconBuild } from "#scripts/build-beacon.ts"
import { sha256, startBeacon, startBeaconHost, stopBeacons, type BeaconHost } from "#scripts/beacon-host.ts"

const BUILDS: readonly BeaconBuild[] = ["aot", "jit"]
const PREVIOUS_VERSION = "0.0.1"
const EXE = process.platform === "win32" ? ".exe" : ""
const [target] = selectTargets("jit", true, process)
if (target === undefined) throw new Error("this host ships no beacon")

const root = mkdtempSync(join(tmpdir(), "kanna-beacon-verify-"))
let checks = 0
let failures = 0

async function check(name: string, run: (host: BeaconHost, dir: string) => Promise<void>): Promise<void> {
  checks += 1
  const dir = join(root, String(checks))
  const host = await startBeaconHost(dir)
  const started = performance.now()
  try {
    await run(host, join(dir, "beacon"))
    process.stdout.write(`ok    ${name} (${Math.round(performance.now() - started)} ms)\n`)
  } catch (error) {
    failures += 1
    process.stdout.write(`FAIL  ${name}\n${toError(error).stack ?? ""}\n`)
  } finally {
    await host.stop()
  }
}

async function pairWith(host: BeaconHost, binary: string, home: string): Promise<string> {
  const paired = await startBeacon(binary, ["pair", host.url, host.mintCode()], home).finished
  equal(paired.code, 0, paired.stderr)
  return host.newestBeaconId()
}

async function buildPrevious(build: BeaconBuild): Promise<string> {
  const outfile = join(root, `previous-${build}${EXE}`)
  const result = await Bun.build({
    entrypoints: ["src/beacon/entry.adapter.ts"],
    files: { [resolve("package.json")]: JSON.stringify({ ...pkg, version: PREVIOUS_VERSION }) },
    compile: { outfile, aot: build === "aot" },
  })
  equal(result.success, true)
  return outfile
}

async function verifyCommandLine(host: BeaconHost, binary: string, home: string): Promise<void> {
  const version = await startBeacon(binary, ["version"], home).finished
  deepEqual([version.stdout, version.code], [pkg.version, 0])
  equal((await startBeacon(binary, ["dance"], home).finished).code, 64)
  equal((await startBeacon(binary, ["run"], home).finished).code, 1)
  const refused = await startBeacon(binary, ["pair", host.url, "AAAAAAAA"], home).finished
  equal(refused.code, 1)
  match(refused.stderr, /pairing failed: unknown/)
}

async function verifyRequests(host: BeaconHost, binary: string, id: string, files: string): Promise<void> {
  const bytes = Uint8Array.from({ length: 9_000_000 }, (_, index) => (index * 31) % 251)
  writeFileSync(join(files, "notes.txt"), "alpha\nneedle 42\nxin chào\n")
  writeFileSync(join(files, "blob.bin"), bytes)
  const answer = async (request: Parameters<BeaconHost["request"]>[1]) => JSON.stringify((await host.request(id, request)).result)

  match(await answer({ op: "stat", path: join(files, "blob.bin") }), /9000000/)
  match(await answer({ op: "read", path: join(files, "notes.txt"), offset: 0, limit: 1000 }), /xin chào/)
  match(await answer({ op: "glob", path: `${files.replaceAll("\\", "/")}/*.txt` }), /notes\.txt/)
  match(await answer({ op: "grep", root: files, pattern: "needle \\d+" }), /needle 42/)
  match(await answer({ op: "fetch", path: join(files, "blob.bin") }), /9000000/)
  await rejects(host.request(id, { op: "read", path: join(files, "..", "state.json"), offset: 0, limit: 10 }))

  const nested = await host.request(id, { op: "exec", cmd: binary, args: ["version"] })
  deepEqual([nested.stdout.trim(), nested.exit], [pkg.version, 0])
  const script = await host.request(id, { op: "script", body: "echo from-script" })
  deepEqual([script.stdout.trim(), script.exit], ["from-script", 0])
  const burst = await Promise.all(Array.from({ length: 12 }, () => host.request(id, { op: "exec", cmd: binary, args: ["version"] })))
  equal(burst.every((outcome) => outcome.exit === 0), true)

  const pulled = join(files, "pulled.bin")
  const upload = host.mintTicket({ beaconId: id, direction: "upload", kannaPath: pulled, beaconPath: join(files, "blob.bin") })
  await host.request(id, { op: "upload", path: join(files, "blob.bin"), ticket: upload })
  equal(sha256(readFileSync(pulled)), sha256(bytes))
  const pushed = join(files, "pushed.bin")
  const expected = { size: bytes.byteLength, sha256: sha256(bytes) }
  const download = host.mintTicket({ beaconId: id, direction: "download", kannaPath: pulled, beaconPath: pushed, ...expected })
  await host.request(id, { op: "download", path: pushed, ticket: download, overwrite: false, ...expected })
  equal(sha256(readFileSync(pushed)), expected.sha256)
}

async function verifyLifecycle(host: BeaconHost, binary: string, home: string): Promise<void> {
  const files = join(home, "files")
  mkdirSync(files, { recursive: true })
  const id = await pairWith(host, binary, home)
  await host.grant(id, { exec: true, readRoots: [files], writeRoots: [files] })
  const first = startBeacon(binary, ["run"], home)
  await host.online(id, pkg.version)
  await verifyRequests(host, binary, id, files)

  first.child.kill("SIGKILL")
  await host.offline(id)
  const second = startBeacon(binary, ["run"], home)
  await host.online(id)
  second.child.kill("SIGTERM")
  await second.finished
  await host.offline(id)

  const third = startBeacon(binary, ["run"], home)
  await host.online(id)
  await host.forget(id)
  equal((await third.finished).code, 1)
}

async function verifyUpdate(host: BeaconHost, previous: string, binary: string, released: string, home: string): Promise<void> {
  mkdirSync(home, { recursive: true })
  const installed = join(home, `kanna-beacon${EXE}`)
  await Bun.write(installed, Bun.file(previous), { mode: 0o755 })
  host.publish(released, binary)
  const id = await pairWith(host, installed, home)
  const running = startBeacon(installed, ["run"], home, { KANNA_BEACON_RELEASE_BASE: `${host.url}/releases` })
  await host.online(id, pkg.version)
  equal(sha256(readFileSync(installed)), sha256(readFileSync(binary)))
  notEqual(sha256(readFileSync(installed)), sha256(readFileSync(previous)))
  await host.forget(id)
  equal((await running.finished).code, 1)
}

try {
  const previous = await Promise.all(BUILDS.map(async (build) => ({ build, path: await buildPrevious(build) })))
  for (const build of BUILDS) {
    const binary = resolve(OUT_DIR, assetFor(target, build))
    await check(`${build}: version, usage, unpaired run and refused pairing`, (host, home) => verifyCommandLine(host, binary, home))
    await check(`${build}: pair, serve every request, survive a crash, stop and be forgotten`, (host, home) => verifyLifecycle(host, binary, home))
    for (const old of previous) {
      await check(`${build}: an installed ${old.build} beacon updates itself to this build and restarts`, (host, home) =>
        verifyUpdate(host, old.path, binary, target.asset, home))
    }
  }
} finally {
  stopBeacons()
  if (failures === 0) rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
process.exit(failures === 0 ? 0 : 1)
