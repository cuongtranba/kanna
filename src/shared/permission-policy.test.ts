import { expect, test } from "vite-plus/test"
import { POLICY_DEFAULT, POLICY_TERMINAL_STATUSES } from "#shared/permission-policy.ts"

test("default policy uses 'ask' verdict and has built-in deny patterns", () => {
  expect(POLICY_DEFAULT.defaultAction).toBe("ask")
  expect(POLICY_DEFAULT.readPathDeny).toContain("~/.ssh")
  expect(POLICY_DEFAULT.readPathDeny).toContain("~/.claude")
  expect(POLICY_DEFAULT.writePathDeny).toContain("/etc/**")
})

test("terminal statuses set includes timeout/canceled/arg_mismatch", () => {
  expect(POLICY_TERMINAL_STATUSES.has("answered")).toBe(true)
  expect(POLICY_TERMINAL_STATUSES.has("timeout")).toBe(true)
  expect(POLICY_TERMINAL_STATUSES.has("canceled")).toBe(true)
  expect(POLICY_TERMINAL_STATUSES.has("session_closed")).toBe(true)
  expect(POLICY_TERMINAL_STATUSES.has("arg_mismatch")).toBe(true)
})
