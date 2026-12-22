import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { cpus, tmpdir } from "node:os"
import { join, resolve } from "node:path"
import type { BeaconRequest } from "#shared/beacon-protocol.ts"
import { sha256, startBeacon, startBeaconHost, type BeaconHost } from "#scripts/beacon-host.ts"
import { SampleTable } from "#scripts/perf/samples.ts"

const ROUNDS = Number(process.env.ROUNDS ?? 12)
const READS = 1000
const CONCURRENCY = 8
const GREPS = 20
const PAIRED_REQUESTS = 2000
const UPDATES_OFF = { KANNA_BEACON_AUTO_UPDATE: "disabled" }
const MIB = 1024 * 1024
const DOWNLOAD = Buffer.alloc(64 * MIB, 7)
const DOWNLOAD_CLAIM = { size: DOWNLOAD.byteLength, sha256: sha256(DOWNLOAD) }
const ONE_CHUNK_BYTES = 8 * MIB
const UPLOADS = 8

const variants = process.argv.slice(2).map((argument) => {
  const [label, path] = argument.split("=")
  if (!label || !path) throw new Error("usage: bun run scripts/perf/beacon-bench.ts <label>=<binary> ...")
  return { label, path: resolve(path) }
})

const root = mkdtempSync(join(tmpdir(), "kanna-beacon-bench-"))
const samples = new SampleTable()
const files = join(root, "files")
mkdirSync(files)
writeFileSync(join(files, "read.txt"), "a line of plain text for the read window\n".repeat(1600))
writeFileSync(join(files, "one-chunk.bin"), Buffer.alloc(ONE_CHUNK_BYTES, 7))
writeFileSync(join(root, "download.bin"), DOWNLOAD)
for (let index = 0; index < 150; index += 1) {
  writeFileSync(join(files, `log-${index}.txt`), `request ${index} took ${index * 7} ms and returned 200\n`.repeat(400))
}

function rssMiB(pid: number): number {
  return Number(Bun.spawnSync(["ps", "-o", "rss=", "-p", String(pid)]).stdout.toString()) / 1024
}

function linuxPeakRssMiB(pid: number): number | null {
  if (process.platform !== "linux") return null
  return Number(/^VmHWM:\s+(\d+) kB$/m.exec(readFileSync(`/proc/${pid}/status`, "utf8"))?.[1]) / 1024
}

async function timed(run: () => Promise<object>): Promise<number> {
  const started = performance.now()
  await run()
  return performance.now() - started
}

async function pairWith(host: BeaconHost, binary: string, home: string): Promise<string> {
  const paired = await startBeacon(binary, ["pair", host.url, host.mintCode()], home).finished
  if (paired.code !== 0) throw new Error(`pairing failed: ${paired.stderr}`)
  const id = host.newestBeaconId()
  await host.grant(id, { exec: true, readRoots: [files], writeRoots: [files], maxConcurrent: CONCURRENCY })
  return id
}

const readRequest: BeaconRequest = { op: "read", path: join(files, "read.txt"), offset: 0, limit: 65_536 }
const grepRequest: BeaconRequest = { op: "grep", root: files, pattern: "took (9\\d+) ms.*zzz" }
const execRequest: BeaconRequest = { op: "exec", cmd: "/usr/bin/true", args: [] }

async function measureService(host: BeaconHost, label: string, binary: string, home: string): Promise<void> {
  const id = await pairWith(host, binary, home)
  const read = () => host.request(id, readRequest)

  const launched = performance.now()
  const { child, finished } = startBeacon(binary, ["run"], home, UPDATES_OFF)
  await host.online(id)
  samples.add("launch to online (ms)", label, performance.now() - launched)
  await read()
  samples.add("launch to first response (ms)", label, performance.now() - launched)
  samples.add("RSS after first response (MiB)", label, rssMiB(child.pid))

  for (let index = 0; index < READS; index += 1) {
    const elapsed = await timed(read)
    if (index < 50) samples.add("read latency, first 50 (ms)", label, elapsed)
  }

  const burst = await timed(() => Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    for (let index = 0; index < READS / CONCURRENCY; index += 1) await read()
  })))
  samples.add(`read throughput at concurrency ${CONCURRENCY} (req/s)`, label, (READS / burst) * 1000)

  for (let index = 0; index < GREPS; index += 1) await host.request(id, grepRequest)
  const from = join(files, "one-chunk.bin")
  for (let index = 0; index < UPLOADS; index += 1) {
    const ticket = host.mintTicket({ beaconId: id, direction: "upload", kannaPath: join(home, `pulled-${index}.bin`), beaconPath: from })
    const elapsed = await timed(() => host.request(id, { op: "upload", path: from, ticket }))
    samples.add("beacon to Kanna, 8 MiB file (MiB/s)", label, (ONE_CHUNK_BYTES / MIB / elapsed) * 1000)
  }
  const to = join(files, "pushed.bin")
  const ticket = host.mintTicket({ beaconId: id, direction: "download", kannaPath: join(root, "download.bin"), beaconPath: to, ...DOWNLOAD_CLAIM })
  const elapsed = await timed(() => host.request(id, { op: "download", path: to, ticket, overwrite: true, ...DOWNLOAD_CLAIM }))
  samples.add("Kanna to beacon, 64 MiB file (MiB/s)", label, (DOWNLOAD.byteLength / MIB / elapsed) * 1000)

  samples.add("RSS after load (MiB)", label, rssMiB(child.pid))
  const linuxPeak = linuxPeakRssMiB(child.pid)
  child.kill("SIGTERM")
  await finished
  const usage = child.resourceUsage()
  if (usage === undefined) throw new Error("no resource usage for an exited beacon")
  samples.add("peak RSS (MiB)", label, linuxPeak ?? usage.maxRSS / MIB)
  samples.add("CPU time, whole run (ms)", label, Number(usage.cpuTime.total) / 1000)
}

async function measurePairedLatency(): Promise<void> {
  const contenders = []
  for (const { label, path } of variants) {
    const dir = join(root, `paired-${label}`)
    const host = await startBeaconHost(dir)
    const home = join(dir, "home")
    const id = await pairWith(host, path, home)
    const { child, finished } = startBeacon(path, ["run"], home, UPDATES_OFF)
    await host.online(id)
    contenders.push({ label, host, id, child, finished })
  }
  const requests = { "read latency, paired (ms)": readRequest, "grep 150 files with a runtime regex, paired (ms)": grepRequest, "exec /usr/bin/true, paired (ms)": execRequest }
  for (const [metric, request] of Object.entries(requests)) {
    for (let index = 0; index < PAIRED_REQUESTS; index += 1) {
      const shuffled = contenders.map((contender) => ({ contender, key: Math.random() })).sort((left, right) => left.key - right.key)
      for (const { contender: { label, host, id } } of shuffled) {
        samples.add(metric, label, await timed(() => host.request(id, request)))
      }
    }
  }
  for (const { host, child, finished } of contenders) {
    child.kill("SIGTERM")
    await finished
    await host.stop()
  }
}

try {
  for (let round = 0; round < ROUNDS; round += 1) {
    for (let offset = 0; offset < variants.length; offset += 1) {
      const variant = variants[(round + offset) % variants.length]
      if (variant === undefined) continue
      const dir = join(root, `${round}-${variant.label}`)
      const host = await startBeaconHost(dir)
      const binary = join(dir, "kanna-beacon")
      copyFileSync(variant.path, binary)
      const version = () => startBeacon(binary, ["version"], join(dir, "home")).finished
      samples.add("version, first launch of a new file (ms)", variant.label, await timed(version))
      for (let index = 0; index < 5; index += 1) samples.add("version, warm launch (ms)", variant.label, await timed(version))
      await measureService(host, variant.label, binary, join(dir, "home"))
      await host.stop()
      rmSync(dir, { recursive: true, force: true })
    }
  }
  if (variants.length > 1) await measurePairedLatency()
} finally {
  rmSync(root, { recursive: true, force: true })
}

const sizes = Object.fromEntries(variants.map(({ label, path }) => [label, statSync(path).size]))
const machine = `${process.platform}-${process.arch}, ${cpus()[0]?.model ?? "unknown CPU"}`
if (process.env.RAW_OUT) writeFileSync(process.env.RAW_OUT, JSON.stringify({ machine, rounds: ROUNDS, sizes, raw: samples.raw }))
process.stdout.write(`${machine}, ${ROUNDS} rounds\n\nSizes: ${JSON.stringify(sizes)}\n\n${samples.toMarkdown()}\n`)
process.exit(0)
