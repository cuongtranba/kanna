import { expect, test } from "vite-plus/test"
import type { McpServerConfig } from "#shared/types.ts"
import { connectorNeedsAttention, connectorStatus, connectorStatusLabel } from "#client/lib/connectorStatus.ts"

const BASE = { id: "design", name: "design", enabled: true, createdAt: "", updatedAt: "", transport: "http" as const, url: "https://example.com/mcp", headers: {} }

function statusOf(server: McpServerConfig): string {
  const status = connectorStatus(server)
  return `${connectorStatusLabel(status)}${connectorNeedsAttention(status) ? "!" : ""}`
}

test("a connector reads by what the reader has to do about it: sign in first, then a failed test, then connected", () => {
  expect(statusOf({ ...BASE, lastTest: { status: "ok", testedAt: "", toolCount: 3 }, oauth: { enabled: true, status: "unauthenticated" } })).toBe("Sign in needed!")
  expect(statusOf({ ...BASE, lastTest: { status: "error", testedAt: "", message: "refused" } })).toBe("Connection failed!")
  expect(statusOf({ ...BASE, lastTest: { status: "ok", testedAt: "", toolCount: 3 }, oauth: { enabled: true, status: "authenticated" } })).toBe("Connected")
  expect(statusOf({ ...BASE, lastTest: { status: "untested" } })).toBe("Not tested")
})

test("a connector that is switched off asks for nothing, even if its last test failed", () => {
  expect(statusOf({ ...BASE, enabled: false, lastTest: { status: "error", testedAt: "", message: "refused" } })).toBe("Off")
})
