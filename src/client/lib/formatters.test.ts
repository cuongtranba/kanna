import { describe, expect, test } from "vite-plus/test"
import { formatBashCommandTitle, formatSidebarAgeLabel, truncateEndEllipsis } from "#client/lib/formatters.ts"

describe("formatBashCommandTitle", () => {
  test("unwraps codex zsh -lc commands", () => {
    expect(formatBashCommandTitle("/bin/zsh -lc 'bun test --help'")).toBe("bun test --help")
  })

  test("unwraps unquoted shell wrapper commands", () => {
    expect(formatBashCommandTitle("/bin/zsh -lc pwd")).toBe("pwd")
  })

  test("unwraps env-prefixed bash commands", () => {
    expect(formatBashCommandTitle("/usr/bin/env bash -lc \"npm run check\"")).toBe("npm run check")
  })

  test("unwraps sh -c commands", () => {
    expect(formatBashCommandTitle("sh -c 'ls -la src'")).toBe("ls -la src")
  })

  test("unwraps cmd /c commands", () => {
    expect(formatBashCommandTitle("cmd /c \"dir\"")).toBe("dir")
  })

  test("unwraps powershell command invocations", () => {
    expect(formatBashCommandTitle("powershell -NoProfile -Command \"Get-ChildItem\"")).toBe("Get-ChildItem")
  })

  test("leaves plain commands alone", () => {
    expect(formatBashCommandTitle("bun test --help")).toBe("bun test --help")
  })
})

describe("formatSidebarAgeLabel", () => {
  const now = Date.UTC(2026, 2, 17, 12, 0, 0)

  test("returns null when there is no sent message timestamp", () => {
    expect(formatSidebarAgeLabel(undefined, now)).toBeNull()
  })

  test("clamps future timestamps to now", () => {
    expect(formatSidebarAgeLabel(now + 1_000, now)).toBe("now")
  })

  test("shows now for sub-minute deltas", () => {
    expect(formatSidebarAgeLabel(now, now)).toBe("now")
    expect(formatSidebarAgeLabel(now - 59_000, now)).toBe("now")
  })

  test("shows whole minutes for under an hour", () => {
    expect(formatSidebarAgeLabel(now - 60_000, now)).toBe("1m")
    expect(formatSidebarAgeLabel(now - 61_000, now)).toBe("1m")
    expect(formatSidebarAgeLabel(now - 30 * 60_000, now)).toBe("30m")
  })

  test("shows whole hours for under a day", () => {
    expect(formatSidebarAgeLabel(now - 60 * 60_000, now)).toBe("1h")
    expect(formatSidebarAgeLabel(now - 16 * 60 * 60_000, now)).toBe("16h")
  })

  test("shows whole days for under a week", () => {
    expect(formatSidebarAgeLabel(now - 24 * 60 * 60_000, now)).toBe("1d")
    expect(formatSidebarAgeLabel(now - 6 * 24 * 60 * 60_000, now)).toBe("6d")
  })

  test("shows whole weeks for seven days and up", () => {
    expect(formatSidebarAgeLabel(now - 7 * 24 * 60 * 60_000, now)).toBe("1w")
    expect(formatSidebarAgeLabel(now - 14 * 24 * 60 * 60_000, now)).toBe("2w")
  })
})

describe("truncateEndEllipsis", () => {
  test("returns short strings unchanged", () => {
    expect(truncateEndEllipsis("short", 10)).toBe("short")
  })
  test("cuts to maxChars including the ellipsis", () => {
    expect(truncateEndEllipsis("abcdefghij", 5)).toBe("abcd…")
    expect(truncateEndEllipsis("abcdefghij", 5).length).toBe(5)
  })
  test("trims whitespace left at the cut", () => {
    expect(truncateEndEllipsis("abc defghi", 5)).toBe("abc…")
  })
})
