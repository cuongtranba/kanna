import { FRAME_NAME, type Viewport } from "#e2e/visual/matrix.ts"

export function mountVisualFrame(viewport: Viewport): HTMLIFrameElement {
  document.documentElement.style.margin = "0"
  document.body.style.margin = "0"
  document.body.replaceChildren()
  const frame = document.createElement("iframe")
  frame.name = FRAME_NAME
  frame.style.cssText = "position:fixed;left:0;top:0;border:0;display:block;width:" + String(viewport.width) + "px;height:" + String(viewport.height) + "px"
  document.body.append(frame)
  return frame
}
