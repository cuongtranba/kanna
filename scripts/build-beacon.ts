import { rmSync } from "node:fs"
import { join } from "node:path"
import { BEACON_RELEASE_TARGETS, type BeaconReleaseTarget } from "#beacon/self-update.ts"
import { compileAheadOfTime, type AotProgram } from "#scripts/aot-build.ts"

export const OUT_DIR = "dist-beacon"

export function hostTarget(host: Pick<BeaconReleaseTarget, "platform" | "arch">): BeaconReleaseTarget {
  const target = BEACON_RELEASE_TARGETS.find(({ platform, arch }) => platform === host.platform && arch === host.arch)
  if (target === undefined) throw new Error(`no beacon target for host ${host.platform}-${host.arch}`)
  return target
}

export function beaconProgram(target: BeaconReleaseTarget): AotProgram {
  return { entry: "src/beacon/entry.adapter.ts", outfile: join(OUT_DIR, target.asset), compile: { target: target.bunTarget } }
}

if (import.meta.main) {
  const program = beaconProgram(hostTarget(process))
  rmSync(program.outfile, { force: true })
  await compileAheadOfTime(program)
  process.stdout.write(`build-beacon: built ${program.outfile}\n`)
}
