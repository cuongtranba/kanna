import { EventStore } from "#server/event-store.ts"
import { InMemoryStorageBackend } from "#server/test-helpers/in-memory-storage.ts"

const sharedBackends = new Map<string, InMemoryStorageBackend>()

export function createTestEventStore(dataDir: string = "/virtual-test-data"): EventStore {
  let backend = sharedBackends.get(dataDir)
  if (!backend) {
    backend = new InMemoryStorageBackend()
    sharedBackends.set(dataDir, backend)
  }
  return new EventStore(dataDir, backend, undefined, () => null)
}

export function resetTestEventStorage(): void {
  sharedBackends.clear()
}
