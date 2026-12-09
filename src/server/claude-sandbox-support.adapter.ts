export function claudeSandboxSupported(): boolean {
  return process.platform !== "win32"
}
