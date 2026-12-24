import { existsSync } from "node:fs"
import pkg from "#package.json"
import { platformVersion, SERVER_PLATFORMS, tarballPath } from "#scripts/npm-packages.ts"

const releases = [
  ...SERVER_PLATFORMS.map((platform) => ({ version: platformVersion(pkg.version, platform), tag: platform })),
  { version: pkg.version, tag: "latest" },
]

const missing = releases.filter(({ version }) => !existsSync(tarballPath(version)))
if (missing.length > 0) throw new Error(`not publishing: no tarball for ${missing.map(({ version }) => version).join(", ")}`)

for (const { version, tag } of releases) {
  const spec = `${pkg.name}@${version}`
  if (Bun.spawnSync(["npm", "view", spec, "version"], { stdin: "ignore" }).stdout.toString().trim() === version) {
    process.stdout.write(`publish-npm: ${spec} is already published\n`)
    continue
  }
  const argv = ["npm", "publish", `./${tarballPath(version)}`, "--provenance", "--access", "public", "--tag", tag]
  const code = await Bun.spawn(argv, { stdin: "ignore", stdout: "inherit", stderr: "inherit" }).exited
  if (code !== 0) throw new Error(`publishing ${spec} failed with exit code ${code}`)
}
