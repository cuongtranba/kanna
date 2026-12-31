import { expect, test } from "vite-plus/test"
import { voiceChoiceLabel, voiceStatusLabel } from "#client/lib/voice/voiceStatus.ts"

const LISTENING = { phase: "listening", progress: null, partial: "", error: null } as const

test("a language that still has to be downloaded shows its size, a downloaded one does not", () => {
  expect(voiceChoiceLabel({ code: "vi", needsDownload: true })).toBe("Tiếng Việt · 35 MB")
  expect(voiceChoiceLabel({ code: "vi", needsDownload: false })).toBe("Tiếng Việt")
})

test("while listening the status names the language until words arrive", () => {
  expect(voiceStatusLabel(LISTENING, "vi")).toBe("Listening for Tiếng Việt…")
  expect(voiceStatusLabel({ ...LISTENING, partial: "xin chào" }, "vi")).toBe("xin chào")
})
