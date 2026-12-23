import type { TestProject } from "vite-plus/test/node"
import { startVisualFixture } from "#e2e/visual/fixture.ts"

export default async function setup(project: TestProject) {
  const running = await startVisualFixture()
  project.provide("kannaVisual", running.fixture)
  return async () => { await running.stop() }
}
