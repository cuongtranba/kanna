import { existsSync } from "node:fs"
import { bin as cloudflaredBin, ConfigHandler, install as installCloudflared, Tunnel } from "cloudflared"

const TUNNEL_TOKEN_ENV_VAR = "TUNNEL_TOKEN"

export const defaultCloudflaredBin = cloudflaredBin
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
