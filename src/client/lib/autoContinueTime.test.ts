import { describe, expect, test } from "vite-plus/test"
import { formatLocal, parseLocal } from "#client/lib/autoContinueTime.ts"

describe("formatLocal / parseLocal", () => {
  test("formatLocal in UTC produces dd/mm/yyyy hh:mm", () => {
    const result = formatLocal(Date.UTC(2026, 3, 22, 17, 5), "UTC")
    expect(result).toBe("22/04/2026 17:05")
  })

  test("formatLocal with Asia/Saigon shifts to +07:00", () => {
    const result = formatLocal(Date.UTC(2026, 3, 22, 17, 0), "Asia/Saigon")
    expect(result).toBe("23/04/2026 00:00")
  })

  test("formatLocal with tz=system shows the time in the host's zone", () => {
    expect(formatLocal(Date.UTC(2026, 3, 22, 17, 0), "system", "Asia/Saigon")).toBe("23/04/2026 00:00")
    expect(formatLocal(new Date(2026, 3, 22, 12, 0).getTime(), "system")).toBe("22/04/2026 12:00")
  })

  test("parseLocal accepts well-formed dd/mm/yyyy hh:mm", () => {
    const millis = parseLocal("23/04/2026 00:00", "Asia/Saigon")
    expect(millis).toBe(Date.UTC(2026, 3, 22, 17, 0))
  })

  test("parseLocal rejects malformed input", () => {
    expect(parseLocal("22-04-2026 17:05", "UTC")).toBeNull()
    expect(parseLocal("32/04/2026 17:05", "UTC")).toBeNull()
    expect(parseLocal("22/04/2026", "UTC")).toBeNull()
  })
})
