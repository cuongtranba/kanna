import { describe, expect, test } from "vite-plus/test"
import { parseMemory, rankMemories, renderMemoryIndex, secretIn, serializeMemory, type MemoryRecord } from "#shared/memory/document.ts"

function record(name: string, overrides: Partial<MemoryRecord> = {}): MemoryRecord {
  return { name, description: `About ${name}`, type: "project", content: "Body.", updatedAt: Date.UTC(2026, 0, 2), ...overrides }
}

describe("memory documents", () => {
  test("a note written to disk parses back to the same note", () => {
    const original = record("merge-freeze", { content: "Freeze starts 2026-03-05.\n\nWhy: mobile release cut." })

    expect(parseMemory(serializeMemory(original))).toEqual(original)
  })

  test("text without frontmatter is not a note", () => {
    expect(parseMemory("# Just a heading")).toBeNull()
  })

  test("an index that would pass its size cap says how many notes it left out", () => {
    const records = Array.from({ length: 10 }, (_, index) => record(`note-${index}`))
    const oneLine = renderMemoryIndex(records.slice(0, 1)).length

    const index = renderMemoryIndex(records, oneLine * 3 + 3)

    expect(index.split("\n")).toHaveLength(4)
    expect(index).toContain("(7 more not shown")
  })

  test("search ranks a match in the description above a match in the body", () => {
    const inBody = record("ci-notes", { content: "The database is seeded in CI." })
    const inHeadline = record("testing-policy", { description: "Integration tests use a real database" })

    expect(rankMemories([inBody, inHeadline, record("unrelated")], "database", 5).map((hit) => hit.name)).toEqual([
      "testing-policy",
      "ci-notes",
    ])
  })

  test("a pasted private key is recognised as a secret and ordinary prose is not", () => {
    expect(secretIn(`-----BEGIN ${"RSA"} PRIVATE KEY-----`)).not.toBeNull()
    expect(secretIn("The API key lives in 1Password under Deploy.")).toBeNull()
  })
})
