import { mkdirSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { BEACON_RELEASE_TARGETS, type BeaconReleaseTarget } from "#beacon/self-update.ts"

export const OUT_DIR = "dist-beacon"
const ENTRY = "src/beacon/entry.adapter.ts"

export function hostTarget(host: Pick<BeaconReleaseTarget, "platform" | "arch">): BeaconReleaseTarget {
  const target = BEACON_RELEASE_TARGETS.find(({ platform, arch }) => platform === host.platform && arch === host.arch)
  if (target === undefined) throw new Error(`no beacon target for host ${host.platform}-${host.arch}`)
  return target
}

export function compileArgv(target: BeaconReleaseTarget, outfile: string): readonly string[] {
  return ["build", "--compile", "--aot", `--target=${target.bunTarget}`, `--outfile=${outfile}`, ENTRY]
}

export function embedsJavaScriptBundle(executable: Buffer): boolean {
  return executable.includes(`// ${ENTRY}`)
}

async function main(): Promise<number> {
  const target = hostTarget(process)
  const outfile = join(OUT_DIR, target.asset)
  mkdirSync(OUT_DIR, { recursive: true })
  rmSync(outfile, { force: true })
  const child = Bun.spawn([process.execPath, ...compileArgv(target, outfile)], { stdin: "ignore", stdout: "inherit", stderr: "inherit" })
  const code = await child.exited
  if (code !== 0) {
    process.stderr.write(`build-beacon: ${target.asset} failed with exit code ${code}\n`)
    return 1
  }
  if (embedsJavaScriptBundle(readFileSync(outfile))) {
    rmSync(outfile)
    process.stderr.write(`build-beacon: Bun ${Bun.version} did not compile ${target.asset} ahead of time; Bun before 1.5 ignores --aot\n`)
    return 1
  }
  process.stdout.write(`build-beacon: built ${outfile}\n`)
  return 0
}

if (import.meta.main) process.exitCode = await main()
