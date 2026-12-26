import { expect, test } from "vite-plus/test"
import { storageAdapter } from "#client/adapters/storage.adapter.ts"
import { makeFakeStoragePort } from "#client/adapters/testing/makeFakePorts.ts"

test("a write to full browser storage reports that nothing was saved and keeps the old value", () => {
  let full = false
  const { store, ...held } = makeFakeStoragePort()
  const adapter = storageAdapter(() => ({
    ...held,
    setItem: (key, value) => {
      if (full) throw new DOMException("full", "QuotaExceededError")
      store.set(key, value)
    },
  }))
  expect(adapter.setItem("kanna:test", "saved")).toBe(true)
  full = true
  expect(adapter.setItem("kanna:test", "lost")).toBe(false)
  expect(adapter.getItem("kanna:test")).toBe("saved")
})
