import type { DomPort } from "#client/ports/domPort.ts"

const IME_COMPOSITION_KEY_CODE = 229

export function isCommittedEnter(event: Pick<KeyboardEvent, "key" | "isComposing" | "keyCode">): boolean {
  return event.key === "Enter" && !event.isComposing && event.keyCode !== IME_COMPOSITION_KEY_CODE
}

function isTouchKeyboard(dom: DomPort): boolean {
  return dom.isTouchDevice() && !dom.matchesMediaQuery("(hover: hover) and (pointer: fine)")
}

export function enterSends(event: Pick<KeyboardEvent, "key" | "isComposing" | "keyCode" | "shiftKey">, dom: DomPort): boolean {
  return isCommittedEnter(event) && !event.shiftKey && !isTouchKeyboard(dom)
}
