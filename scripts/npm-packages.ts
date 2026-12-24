import { chmodSync, copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import pkg from "#package.json"
import { SERVER_PROGRAM } from "#scripts/build-server.ts"

export const NPM_DIR = "dist-npm"

export const SERVER_PLATFORMS = ["darwin-arm64", "darwin-x64", "linux-arm64", "linux-x64"] as const

export type ServerPlatform = (typeof SERVER_PLATFORMS)[number]

const CLAUDE_SDK = "@anthropic-ai/claude-agent-sdk"
const LAUNCHER = "bin/kanna"

const SHARED_FIELDS = {
  name: pkg.name,
  description: pkg.description,
  license: pkg.license,
  repository: pkg.repository,
}

export function hostPlatform(host: { readonly platform: string; readonly arch: string }): ServerPlatform {
  const platform = SERVER_PLATFORMS.find((candidate) => candidate === `${host.platform}-${host.arch}`)
  if (platform === undefined) throw new Error(`Kanna does not ship for ${host.platform}-${host.arch}`)
  return platform
}

export function platformVersion(version: string, platform: ServerPlatform): string {
  return `${version}-${platform}`
}

export function launcherManifest(version: string) {
  return {
    ...SHARED_FIELDS,
    version,
    keywords: pkg.keywords,
    bin: { kanna: LAUNCHER },
    optionalDependencies: Object.fromEntries(
      SERVER_PLATFORMS.map((platform) => [`${pkg.name}-${platform}`, `npm:${pkg.name}@${platformVersion(version, platform)}`]),
    ),
  }
}

export function platformManifest(version: string, platform: ServerPlatform) {
  const [os, cpu] = platform.split("-")
  return {
    ...SHARED_FIELDS,
    version: platformVersion(version, platform),
    os: [os],
    cpu: [cpu],
    ...(os === "linux" ? { libc: ["glibc"] } : {}),
    dependencies: { [`${CLAUDE_SDK}-${platform}`]: pkg.dependencies[CLAUDE_SDK] },
  }
}

export function tarballPath(version: string): string {
  return join(NPM_DIR, `${pkg.name.replace("@", "").replace("/", "-")}-${version}.tgz`)
}

async function pack(manifest: { readonly version: string }, files: Readonly<Record<string, string>>): Promise<void> {
  const dir = join(NPM_DIR, manifest.version)
  rmSync(dir, { recursive: true, force: true })
  for (const [target, source] of Object.entries({ ...files, "README.md": "README.md", LICENSE: "LICENSE" })) {
    mkdirSync(join(dir, target, ".."), { recursive: true })
    copyFileSync(source, join(dir, target))
  }
  writeFileSync(join(dir, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`)
  const code = await Bun.spawn(["npm", "pack", "--pack-destination", ".."], { cwd: dir, stdin: "ignore", stdout: "inherit", stderr: "inherit" }).exited
  if (code !== 0) throw new Error(`npm pack of ${manifest.version} failed with exit code ${code}`)
  rmSync(dir, { recursive: true })
}

if (import.meta.main) {
  chmodSync(SERVER_PROGRAM.outfile, 0o755)
  await pack(platformManifest(pkg.version, hostPlatform(process)), { kanna: SERVER_PROGRAM.outfile })
  await pack(launcherManifest(pkg.version), { [LAUNCHER]: LAUNCHER })
}
