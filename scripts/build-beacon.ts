import { mkdirSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { BEACON_RELEASE_TARGETS, type BeaconReleaseTarget } from "#beacon/self-update.ts"

export type BeaconBuild = "aot" | "jit"

export const OUT_DIR = "dist-beacon"
const ENTRY = "src/beacon/entry.adapter.ts"

type Host = Pick<BeaconReleaseTarget, "platform" | "arch">

export function selectTargets(build: BeaconBuild, hostOnly: boolean, host: Host): readonly BeaconReleaseTarget[] {
  if (build === "jit" && !hostOnly) return BEACON_RELEASE_TARGETS
  const targets = BEACON_RELEASE_TARGETS.filter(({ platform, arch }) => platform === host.platform && arch === host.arch)
  if (targets.length === 0) throw new Error(`no beacon target for host ${host.platform}-${host.arch}`)
  return targets
}

export function assetFor(target: BeaconReleaseTarget, build: BeaconBuild): string {
  return build === "aot" ? target.asset : target.asset.replace(/(\.exe)?$/, "-jit$1")
}

export function compileArgv(target: BeaconReleaseTarget, build: BeaconBuild, outfile: string): readonly string[] {
  const mode = build === "aot" ? "--aot" : "--trim"
  return ["build", "--compile", mode, `--target=${target.bunTarget}`, `--outfile=${outfile}`, ENTRY]
}

export function embedsJavaScriptBundle(executable: Buffer): boolean {
  return executable.includes(`// ${ENTRY}`)
}

async function compile(target: BeaconReleaseTarget, build: BeaconBuild): Promise<boolean> {
  const asset = assetFor(target, build)
  const outfile = join(OUT_DIR, asset)
  rmSync(outfile, { force: true })
  const child = Bun.spawn([process.execPath, ...compileArgv(target, build, outfile)], { stdin: "ignore", stdout: "inherit", stderr: "inherit" })
  const code = await child.exited
  if (code !== 0) {
    process.stderr.write(`build-beacon: ${asset} failed with exit code ${code}\n`)
    return false
  }
  if (embedsJavaScriptBundle(readFileSync(outfile)) !== (build === "jit")) {
    rmSync(outfile)
    process.stderr.write(`build-beacon: Bun ${Bun.version} did not produce the ${build} build of ${asset}; Bun before 1.5 ignores --aot\n`)
    return false
  }
  return true
}

async function main(argv: readonly string[]): Promise<number> {
  const build = argv.includes("--jit") ? "jit" : "aot"
  const targets = selectTargets(build, argv.includes("--host"), process)
  mkdirSync(OUT_DIR, { recursive: true })
  let built = 0
  for (const target of targets) {
    if (await compile(target, build)) built += 1
  }
  process.stdout.write(`build-beacon: ${built}/${targets.length} ${build} binaries in ${OUT_DIR}/\n`)
  return built === targets.length ? 0 : 1
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2))
