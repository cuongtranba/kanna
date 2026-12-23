import { describe, expect, test } from "vite-plus/test"
import { createProjectRouter, ROUTE_CHOICES, type ProjectHistory, type RoutableSession } from "#server/project-router.ts"
import type { RelevanceProject } from "#server/project-relevance.ts"

const NOW = 1_800_000_000_000
const HOUR = 60 * 60 * 1_000

const PROJECTS: RelevanceProject[] = ["ledger", "atlas", "harbor", "meadow"].map((name) => ({ id: `p-${name}`, title: name, localPath: `/work/${name}` }))

const OPENINGS: Record<string, { projectId: string; prompt: string }> = {
  "c-1": { projectId: "p-ledger", prompt: "Reconcile the invoice totals with the bank export" },
  "c-2": { projectId: "p-ledger", prompt: "Round the invoice tax the way the bank does" },
  "c-3": { projectId: "p-atlas", prompt: "Draw the coastline tiles at zoom nine" },
}

const SESSIONS: RoutableSession[] = Object.entries(OPENINGS).map(([id, { projectId }], index) => ({ id, projectId, title: "Session", createdAt: NOW - (index + 1) * HOUR }))

type Answer = { name: string; confidence: "high" | "medium" | "low" }

function router(answer: (prompt: string) => Promise<Answer | null>, overrides: Partial<ProjectHistory> = {}, modelTimeoutMs = 1_000) {
  const history: ProjectHistory = {
    listProjects: () => PROJECTS,
    listSessions: () => SESSIONS,
    readOpeningPrompt: (chatId) => OPENINGS[chatId]?.prompt ?? null,
    folderExists: () => true,
    ...overrides,
  }
  return createProjectRouter(history, async (args) => {
    const reply = await answer(args.prompt)
    if (reply === null) return null
    const listed = args.prompt.split("\n").find((line) => line.includes(` | /work/${reply.name} | `)) ?? ""
    return args.parse({ id: Number.parseInt(listed, 10), confidence: reply.confidence })
  }, { now: () => NOW, modelTimeoutMs })
}

const neverAsked = async () => {
  throw new Error("the model was asked")
}

describe("choosing the project for a message sent without one", () => {
  test("a message naming the project the user is working in is settled by the local index even when the model is unavailable", async () => {
    const route = await router(neverAsked).route("Fix the ledger invoice rounding")
    expect(route).toMatchObject({ sure: true })
    expect(route.projectIds[0]).toBe("p-ledger")
  })

  test("a message the index cannot settle starts where the model is confident it belongs", async () => {
    const route = await router(async () => ({ name: "harbor", confidence: "high" })).route("Make it faster")
    expect(route).toMatchObject({ sure: true })
    expect(route.projectIds[0]).toBe("p-harbor")
  })

  test("a model that is not confident makes Kanna ask, with the model's pick first and at most three choices", async () => {
    const route = await router(async () => ({ name: "meadow", confidence: "medium" })).route("Make it faster")
    expect(route.sure).toBe(false)
    expect(route.projectIds[0]).toBe("p-meadow")
    expect(new Set(route.projectIds).size).toBe(ROUTE_CHOICES)
  })

  test.each([
    ["fails", neverAsked],
    ["never answers", () => new Promise<null>(() => {})],
  ])("a model that %s makes Kanna ask instead of guessing, with the best match first", async (_case, answer) => {
    const route = await router(answer, {}, 5).route("The bank export has a wrong invoice")
    expect(route.sure).toBe(false)
    expect(route.projectIds[0]).toBe("p-ledger")
  })

  test("a project whose folder is gone is never chosen or offered", async () => {
    const route = await router(neverAsked, { folderExists: (localPath) => localPath !== "/work/ledger" }).route("Fix the ledger invoice rounding")
    expect(route.projectIds).not.toContain("p-ledger")
  })

  test("the only project is used without asking anyone", async () => {
    expect(await router(neverAsked, { listProjects: () => PROJECTS.slice(1, 2) }).route("Hello")).toEqual({ sure: true, projectIds: ["p-atlas"] })
  })
})
