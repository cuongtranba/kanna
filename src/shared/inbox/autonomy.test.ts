import { expect, test } from "vite-plus/test"
import { AGENT_PROVIDERS } from "#shared/core-types.ts"
import { providerAllowsAuto } from "#shared/inbox/autonomy.ts"

test("Auto-send is offered only to handlers whose tool calls Kanna can stop", () => {
  const allowed = AGENT_PROVIDERS.filter((provider) => providerAllowsAuto(provider))

  expect(allowed).toEqual(["claude", "openrouter", "custom"])
  expect(providerAllowsAuto(undefined)).toBe(true)
})
