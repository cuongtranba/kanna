import { describe, expect, test } from "vite-plus/test"
import {
  MEMORY_DREAM_MIN_HOURS_BOUND,
  MEMORY_SETTINGS_DEFAULTS,
  normalizeMemorySettings,
} from "#shared/settings/memory.ts"

describe("normalizeMemorySettings", () => {
  test("memory is off until the user turns it on", () => {
    const warnings: string[] = []
    expect(normalizeMemorySettings(undefined, warnings)).toEqual({
      enabled: false,
      directory: "",
      extractionEnabled: true,
      dreamEnabled: true,
      dreamMinHours: 24,
      dreamMinSessions: 5,
    })
    expect(warnings).toHaveLength(0)
  })

  test("keeps the stored switches, directory and dream gates", () => {
    const warnings: string[] = []
    const stored = {
      enabled: true,
      directory: "  /srv/kanna-memory  ",
      extractionEnabled: false,
      dreamEnabled: false,
      dreamMinHours: 6,
      dreamMinSessions: 2,
    }
    expect(normalizeMemorySettings(stored, warnings)).toEqual({ ...stored, directory: "/srv/kanna-memory" })
    expect(warnings).toHaveLength(0)
  })

  test("a relative directory is refused, so notes never land under the server's working directory", () => {
    const warnings: string[] = []
    expect(normalizeMemorySettings({ directory: "notes/memory" }, warnings).directory).toBe("")
    expect(warnings).toEqual(["memory.directory must be an absolute path, or empty for Kanna's data folder"])
  })

  test("a malformed field falls back to its default and is reported", () => {
    const warnings: string[] = []
    const result = normalizeMemorySettings({ enabled: "yes", directory: 7, dreamMinHours: 0 }, warnings)
    expect(result.enabled).toBe(MEMORY_SETTINGS_DEFAULTS.enabled)
    expect(result.directory).toBe("")
    expect(result.dreamMinHours).toBe(MEMORY_DREAM_MIN_HOURS_BOUND.min)
    expect(warnings).toEqual([
      "memory.enabled must be a boolean",
      "memory.directory must be a string",
      `memory.dreamMinHours must be an integer between ${MEMORY_DREAM_MIN_HOURS_BOUND.min} and ${MEMORY_DREAM_MIN_HOURS_BOUND.max}`,
    ])
  })
})
