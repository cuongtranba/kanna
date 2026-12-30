import { expect, test } from "vite-plus/test"
import { nextSpeechLanguage, preferredSpeechLanguage } from "#client/lib/voice/speechModels.ts"

test("prefers Vietnamese for a Vietnamese browser and English for any other", () => {
  expect(preferredSpeechLanguage("vi-VN")).toBe("vi")
  expect(preferredSpeechLanguage("en-US")).toBe("en")
  expect(preferredSpeechLanguage("fr")).toBe("en")
})

test("cycles through the dictation languages", () => {
  expect(nextSpeechLanguage(nextSpeechLanguage("vi"))).toBe("vi")
  expect(nextSpeechLanguage("vi")).toBe("en")
})
