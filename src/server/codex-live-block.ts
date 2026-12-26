import { boundLiveText, type LiveBlock } from "#shared/live-block.ts"

export class CodexLiveText {
  private itemId: string | null = null
  private text = ""

  append(itemId: string, delta: string): LiveBlock {
    if (itemId !== this.itemId) {
      this.itemId = itemId
      this.text = ""
    }
    this.text = boundLiveText(this.text + delta)
    return { kind: "text", text: this.text }
  }
}
