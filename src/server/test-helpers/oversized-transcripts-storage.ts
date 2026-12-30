import { InMemoryStorageBackend } from "#server/test-helpers/in-memory-storage.ts"

export class OversizedTranscriptsStorage extends InMemoryStorageBackend {
  oversized = false

  override readTextSync(path: string): string {
    if (this.oversized && path.includes("/transcripts/")) throw new Error(`ENOMEM: not enough memory, read '${path}'`)
    return super.readTextSync(path)
  }
}
