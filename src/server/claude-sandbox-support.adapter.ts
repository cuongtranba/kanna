export function claudeSandboxSupported(
  platform: NodeJS.Platform = process.platform,
  which: (command: string) => string | null = Bun.which,
): boolean {
  if (platform === "win32") return false
  if (platform === "linux") return which("bwrap") !== null && which("socat") !== null
  return true
}
