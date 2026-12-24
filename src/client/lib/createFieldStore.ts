import type { StateCreator } from "zustand"
import { createScopedStore, type ScopedStore } from "#client/lib/createScopedStore.tsx"

export type FieldState<TFields> = TFields & { patch: (fields: Partial<TFields>) => void }

export function fieldState<TFields extends object>(initial: TFields): StateCreator<FieldState<TFields>> {
  return (set) => ({ ...initial, patch: (fields) => set((state) => ({ ...state, ...fields })) })
}

export function createFieldStore<TInit, TFields extends object>(
  displayName: string,
  initialFields: (init: TInit) => TFields,
): ScopedStore<TInit, FieldState<TFields>> {
  return createScopedStore(displayName, (init) => fieldState(initialFields(init)))
}
