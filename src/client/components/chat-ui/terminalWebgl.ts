import type { Terminal } from "@xterm/xterm"
import { LOG_PREFIX } from "#shared/branding.ts"
import { onRejected } from "#shared/errors.ts"
import { log } from "#shared/log.ts"

export function drawWithWebgl(terminal: Terminal, onRendererChange: () => void): () => void {
  let isStopped = false
  let release = () => {}

  import("@xterm/addon-webgl").then(({ WebglAddon }) => {
    if (isStopped) return
    const addon = new WebglAddon()
    release = () => addon.dispose()
    addon.onContextLoss(() => {
      log.warn(LOG_PREFIX, "the terminal lost its WebGL context; drawing it with the page")
      addon.dispose()
      onRendererChange()
    })
    try {
      terminal.loadAddon(addon)
    } catch (error) {
      addon.dispose()
      throw error
    }
    onRendererChange()
  }).catch(onRejected((error) => log.warn(LOG_PREFIX, "WebGL is unavailable; drawing the terminal with the page", error)))

  return () => {
    isStopped = true
    release()
  }
}
