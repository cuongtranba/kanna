import { defineConfig, devices } from "@playwright/test"
import base from "../playwright.config"

const ENGINE = process.env.R14ZL_ENGINE ?? "chromium"
const DPR = Number(process.env.R14ZL_DPR ?? "1")
const ENGINE_USE = {
  chromium: { channel: "chrome" },
  firefox: { ...devices["Desktop Firefox"], channel: undefined },
  webkit: { ...devices["Desktop Safari"], channel: undefined },
}

export default defineConfig({
  ...base,
  testDir: "..",
  outputDir: `../.output/test-results-${ENGINE}-dpr${DPR}`,
  use: { ...base.use, ...ENGINE_USE[ENGINE === "firefox" || ENGINE === "webkit" ? ENGINE : "chromium"], viewport: base.use?.viewport, deviceScaleFactor: DPR },
})
