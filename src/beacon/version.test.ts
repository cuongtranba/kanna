import { expect, test } from "vite-plus/test"
import { isBeaconBehind } from "#shared/beacon-status.ts"
import { APP_VERSION } from "#shared/branding.ts"
import { BEACON_VERSION } from "./version"

test("a beacon built from this release is never reported as behind it", () => {
  expect(isBeaconBehind(BEACON_VERSION, APP_VERSION)).toBe(false)
})
