import { beforeEach, describe, expect, test } from "vite-plus/test"
import { migratePreferencesState, usePreferencesStore } from "#client/stores/preferences.ts"

describe("usePreferencesStore", () => {
  beforeEach(() => {
    usePreferencesStore.setState({
      autoResumeOnRateLimit: false,
      typographyOverride: undefined,
      typographyServerDefaultCache: undefined,
    })
  })

  test("autoResumeOnRateLimit defaults to false", () => {
    expect(usePreferencesStore.getInitialState().autoResumeOnRateLimit).toBe(false)
  })

  test("setAutoResumeOnRateLimit updates state", () => {
    usePreferencesStore.getState().setAutoResumeOnRateLimit(true)
    expect(usePreferencesStore.getState().autoResumeOnRateLimit).toBe(true)
  })

  test("setTypographyOverride sets the device override", () => {
    usePreferencesStore.getState().setTypographyOverride("xl")
    expect(usePreferencesStore.getState().typographyOverride).toBe("xl")
  })
})

describe("migratePreferencesState", () => {
  test("a v1 blob survives to v2 with autoResumeOnRateLimit intact and typography fields undefined", () => {
    const migrated = migratePreferencesState({ autoResumeOnRateLimit: true })

    expect(migrated.autoResumeOnRateLimit).toBe(true)
    expect(migrated.typographyOverride).toBeUndefined()
    expect(migrated.typographyServerDefaultCache).toBeUndefined()
  })

  test("garbage typography values are dropped to undefined while autoResumeOnRateLimit survives", () => {
    // biome-ignore lint/suspicious/noExplicitAny: simulating untrusted/hand-edited localStorage JSON
    const migrated = migratePreferencesState({
      autoResumeOnRateLimit: true,
      typographyOverride: "huge" as any,
      typographyServerDefaultCache: 12345 as any,
    })

    expect(migrated.autoResumeOnRateLimit).toBe(true)
    expect(migrated.typographyOverride).toBeUndefined()
    expect(migrated.typographyServerDefaultCache).toBeUndefined()
  })
})
