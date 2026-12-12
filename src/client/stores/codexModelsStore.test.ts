import { expect, test } from "vite-plus/test"
import { selectCodexModels, useCodexModelsStore } from "./codexModelsStore"

test("holds the Codex model catalog the server listed", () => {
  useCodexModelsStore.setState({ catalog: null })
  expect(selectCodexModels(useCodexModelsStore.getState())).toBeNull()

  const catalog = { models: [{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" }], defaultModel: "gpt-6.3-astra" }
  useCodexModelsStore.getState().setCatalog(catalog)

  expect(selectCodexModels(useCodexModelsStore.getState())).toEqual(catalog)
})
