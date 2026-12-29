import { expect, test } from "vite-plus/test"
import { MEMORY_SETTINGS_DEFAULTS } from "#shared/settings/memory.ts"
import { createMemoryAccess } from "#server/memory/memory-access.ts"
import { MemoryStore } from "#server/memory/memory-store.ts"
import { createInMemoryMemoryFiles } from "#server/memory/test-helpers/in-memory-memory-files.ts"

const NOTES = [
  { scope: "project", name: "package-manager", type: "feedback", description: "This repository uses pnpm, never npm", content: "Run installs and scripts with pnpm. The lockfile is pnpm-lock.yaml." },
  { scope: "project", name: "integration-tests-real-db", type: "feedback", description: "Integration tests must hit a real Postgres", content: "Do not stub the database in integration tests; a mocked migration passed and production broke." },
  { scope: "project", name: "release-freeze", type: "project", description: "Merge freeze for the mobile release starts 2027-01-08", content: "No non-critical merges after 2027-01-08 until the mobile branch is cut." },
  { scope: "project", name: "auth-rewrite-reason", type: "project", description: "The auth middleware rewrite is driven by a compliance audit", content: "Legal flagged how session tokens are stored. Favor compliance over ergonomics in scope decisions." },
  { scope: "project", name: "bug-tracker", type: "reference", description: "Pipeline bugs are tracked in the Linear project INGEST", content: "Look in Linear, project INGEST, for the history of a pipeline bug." },
  { scope: "project", name: "latency-dashboard", type: "reference", description: "On-call watches the Grafana latency board", content: "grafana.internal/d/api-latency is the dashboard to check when request handling changes." },
  { scope: "project", name: "deploy-procedure", type: "project", description: "Deploys go through Dokploy after CI is green", content: "Never deploy from a laptop. Merge, wait for CI, then Dokploy redeploys the service." },
  { scope: "global", name: "reply-language", type: "user", description: "The user prefers replies in Vietnamese for explanations", content: "Explain in Vietnamese; keep code, commands and identifiers in English." },
  { scope: "global", name: "user-background", type: "user", description: "Senior Go engineer who is new to React", content: "Frame frontend explanations with backend analogies. Ten years of Go." },
  { scope: "global", name: "no-trailing-summaries", type: "feedback", description: "The user wants terse replies without a closing summary", content: "Stop after the result. They read the diff themselves." },
  { scope: "global", name: "one-bundled-pr", type: "feedback", description: "For refactors the user prefers one bundled pull request", content: "Splitting a refactor into many small pull requests was called needless churn." },
  { scope: "global", name: "commit-style", type: "feedback", description: "Commits follow Conventional Commits with a body explaining why", content: "feat, fix, refactor prefixes; the body says why, not what." },
] as const

const QUERIES: readonly { query: string; expected: string }[] = [
  { query: "which package manager do I install dependencies with", expected: "package-manager" },
  { query: "can I mock the database in the integration tests", expected: "integration-tests-real-db" },
  { query: "when does the merge freeze start", expected: "release-freeze" },
  { query: "why are we rewriting the auth middleware", expected: "auth-rewrite-reason" },
  { query: "where are pipeline bugs tracked", expected: "bug-tracker" },
  { query: "grafana dashboard for latency", expected: "latency-dashboard" },
  { query: "how do we deploy the service", expected: "deploy-procedure" },
  { query: "what language should replies be in", expected: "reply-language" },
  { query: "how much React does the user know", expected: "user-background" },
  { query: "should I end with a summary", expected: "no-trailing-summaries" },
  { query: "split the refactor into several pull requests", expected: "one-bundled-pr" },
  { query: "commit message format", expected: "commit-style" },
]

test("memory_search finds the note that answers a question within its first three results", async () => {
  const access = createMemoryAccess(new MemoryStore(createInMemoryMemoryFiles()), () => ({ ...MEMORY_SETTINGS_DEFAULTS, enabled: true }), false)
  const chat = { projectId: "project-a", writable: true }
  for (const note of NOTES) await access.call(chat, "memory_save", note)

  const misses: string[] = []
  for (const { query, expected } of QUERIES) {
    const found = await access.call(chat, "memory_search", { query, limit: 3 })
    if (!found?.text.includes(`/${expected} [`)) misses.push(query)
  }

  expect(misses).toEqual([])
})
