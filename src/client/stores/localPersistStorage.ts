import { createJSONStorage } from "zustand/middleware"
import { localStorageAdapter } from "#client/adapters/storage.adapter.ts"

export function localPersistStorage<State>() {
  return createJSONStorage<State>(() => ({
    getItem: (key) => localStorageAdapter.getItem(key),
    setItem: (key, value) => {
      localStorageAdapter.setItem(key, value)
    },
    removeItem: (key) => localStorageAdapter.removeItem(key),
  }))
}
