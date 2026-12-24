import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.pw.ts",
  timeout: 90_000,
  outputDir: "./.output/test-results",
  fullyParallel: false,
  workers: 4,
  ignoreSnapshots: process.platform !== "darwin",
  reporter: [["html", { outputFolder: "./.output/html-report", open: "never" }]],
  use: {
    channel: "chrome",
    viewport: { width: 2560, height: 1440 },
    proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1,::1" },
  },
})
