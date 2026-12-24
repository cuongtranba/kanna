import { existsSync } from "node:fs"
import { join } from "node:path"
import { ConfigHandler, install as installCloudflared, Tunnel, use as setCloudflaredBin } from "cloudflared"
import { getDataRootDir } from "#shared/branding.ts"
import { currentHomeDir } from "#server/home-dir.adapter.ts"

const TUNNEL_TOKEN_ENV_VAR = "TUNNEL_TOKEN"

export const defaultCloudflaredBin = process.env.CLOUDFLARED_BIN || join(getDataRootDir(currentHomeDir()), "bin", "cloudflared")
setCloudflaredBin(defaultCloudflaredBin)
export const defaultExistsSync: (path: string) => boolean = existsSync
export const defaultInstallCloudflared = installCloudflared

function withTunnelTokenInEnv(token: string, spawnTunnel: () => Tunnel): Tunnel {
  const previous = process.env[TUNNEL_TOKEN_ENV_VAR]
  process.env[TUNNEL_TOKEN_ENV_VAR] = token
  try {
    return spawnTunnel()
  } finally {
    if (previous === undefined) delete process.env[TUNNEL_TOKEN_ENV_VAR]
    else process.env[TUNNEL_TOKEN_ENV_VAR] = previous
  }
}

export function createNamedTunnel(token: string, localUrl: string): Tunnel {
  const tunnel = withTunnelTokenInEnv(token, () => new Tunnel({ "--url": localUrl }))
  new ConfigHandler(tunnel)
  return tunnel
}
