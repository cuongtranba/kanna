import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { basename } from "node:path"
import pkg from "#package.json"
import { launcherManifest, platformManifest, SERVER_PLATFORMS, tarballPath } from "#scripts/npm-packages.ts"

export interface RegistryFixture {
  readonly npmrc: string
  stop(): Promise<void>
}

export function serveBuiltPackages(): RegistryFixture {
  const manifests = [launcherManifest(pkg.version), ...SERVER_PLATFORMS.map((platform) => platformManifest(pkg.version, platform))]
  const tarballs = new Map(manifests.map(({ version }) => [basename(tarballPath(version)), tarballPath(version)]))

  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(request) {
      const { origin, pathname } = new URL(request.url)
      const tarball = tarballs.get(basename(pathname))
      if (tarball !== undefined) return new Response(Bun.file(tarball))
      if (decodeURIComponent(pathname) !== `/${pkg.name}`) return new Response("not found", { status: 404 })
      const versions = manifests.map((manifest) => {
        const path = tarballPath(manifest.version)
        const integrity = existsSync(path) ? { integrity: `sha512-${createHash("sha512").update(readFileSync(path)).digest("base64")}` } : {}
        return [manifest.version, { ...manifest, dist: { tarball: `${origin}/${basename(path)}`, ...integrity } }]
      })
      return Response.json({ name: pkg.name, "dist-tags": { latest: pkg.version }, versions: Object.fromEntries(versions) })
    },
  })

  const [scope] = pkg.name.split("/")
  return { npmrc: `${scope}:registry=http://127.0.0.1:${server.port}/\n`, stop: () => server.stop(true) }
}
