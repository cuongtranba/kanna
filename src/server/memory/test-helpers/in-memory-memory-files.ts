import type { MemoryFiles } from "#server/memory/memory-store.ts"

export function createInMemoryMemoryFiles(seed: Record<string, string> = {}): MemoryFiles & { paths(): string[] } {
  const entries = new Map<string, string>(Object.entries(seed))
  const key = (dir: string, file: string) => `${dir}/${file}`

  return {
    paths: () => [...entries.keys()].sort(),
    async list(dir) {
      const prefix = `${dir}/`
      const names = new Set<string>()
      for (const entry of entries.keys()) {
        if (entry.startsWith(prefix)) names.add(entry.slice(prefix.length).split("/")[0])
      }
      return [...names]
    },
    async read(dir, file) {
      return entries.get(key(dir, file)) ?? null
    },
    async write(dir, file, text) {
      entries.set(key(dir, file), text)
    },
    async remove(dir, file) {
      return entries.delete(key(dir, file))
    },
  }
}
