import type { TestProject } from "vite-plus/test/node"
import { startVisualFixture } from "./fixture"

export default async function setup(project: TestProject) {
  const running = await startVisualFixture()
  project.provide("kannaVisual", running.fixture)
  return async () => { await running.stop() }
}
