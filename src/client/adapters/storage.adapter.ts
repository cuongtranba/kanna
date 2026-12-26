import type { StoragePort } from "#client/ports/storagePort.ts"

export function storageAdapter(resolve: () => Pick<Storage, keyof StoragePort> | null): StoragePort {
  return {
    getItem(key: string): string | null {
      return resolve()?.getItem(key) ?? null
    },
    setItem(key: string, value: string): boolean {
      try {
        const storage = resolve()
        storage?.setItem(key, value)
        return storage !== null
      } catch {
        return false
      }
    },
    removeItem(key: string): void {
      resolve()?.removeItem(key)
    },
    clear(): void {
      resolve()?.clear()
    },
  }
}

export const localStorageAdapter: StoragePort = storageAdapter(() => (typeof localStorage === "undefined" ? null : localStorage))

export const sessionStorageAdapter: StoragePort = storageAdapter(() => (typeof sessionStorage === "undefined" ? null : sessionStorage))
