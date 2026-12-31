import { describe, expect, test } from "vite-plus/test"
import { withOpenRouterModels } from "#client/app/useProviderCatalog.ts"
import { getProviderCatalog } from "#shared/types.ts"

function openRouterOptions(models: Parameters<typeof withOpenRouterModels>[1]) {
  return withOpenRouterModels([getProviderCatalog("openrouter")], models)[0]?.models ?? []
}

describe("withOpenRouterModels", () => {
  test("shows the retirement date of a retiring model as its requirement hint", () => {
    expect(openRouterOptions([{ id: "google/gemini-3.6-flash", label: "Gemini 3.6 Flash", contextLength: 1000, expiresOn: "2027-01-28" }]))
      .toEqual([{ id: "google/gemini-3.6-flash", label: "Gemini 3.6 Flash", requirementHint: "Retires 2027-01-28" }])
  })

  test("gives a model with no retirement date no requirement hint", () => {
    const [option] = openRouterOptions([{ id: "a/b", label: "A B", contextLength: 1000 }])
    expect(option).toEqual({ id: "a/b", label: "A B" })
    expect(option && Object.hasOwn(option, "requirementHint")).toBe(false)
  })

  test("leaves the other providers untouched", () => {
    const claude = getProviderCatalog("claude")
    expect(withOpenRouterModels([claude], [{ id: "a/b", label: "A B", contextLength: 1, expiresOn: "2027-01-28" }])).toEqual([claude])
  })
})
