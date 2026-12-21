import { defineConfig } from "@playwright/test"
import base from "../playwright.config"

export default defineConfig({
  ...base,
  testDir: "..",
  outputDir: "../.output/test-results-dpr",
  use: { ...base.use, deviceScaleFactor: Number(process.env.R14ZL_DPR ?? "1") },
})
