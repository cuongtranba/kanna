import { defineConfig } from "@playwright/test"

const browserName = process.env.RENDER_BROWSER === "webkit" ? "webkit" : "firefox"

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.poc.pw.ts",
  timeout: 90_000,
  outputDir: "../.output/test-results-cross",
  fullyParallel: false,
  workers: 1,
  reporter: [["line"]],
  use: { browserName, viewport: { width: 1440, height: 900 } },
})
