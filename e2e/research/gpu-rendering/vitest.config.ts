import { resolve } from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite-plus"
import { playwright } from "vite-plus/test/browser-playwright"
import { swapModules } from "#e2e/research/gpu-rendering/lab/swapModules.ts"

const root = resolve(import.meta.dirname, "..", "..", "..")
const here = "e2e/research/gpu-rendering"

function engine(browser: "chromium" | "firefox" | "webkit") {
  return {
    plugins: [swapModules(), react()],
    resolve: { conditions: ["production", "browser"] },
    worker: { format: "es" as const },
    optimizeDeps: { include: ["vite-plus/test/browser", "react", "react/jsx-dev-runtime", "react-dom/client", "react-dom/server", "shiki"], entries: [here + "/lab/**/*.{ts,tsx}"] },
    test: {
      name: browser,
      root,
      include: [here + "/lab/**/*.browser.test.{ts,tsx}"],
      testTimeout: 180_000,
      fileParallelism: false,
      browser: {
        enabled: true,
        headless: true,
        screenshotFailures: false,
        provider: playwright(browser === "chromium" ? { launchOptions: { args: ["--enable-unsafe-webgpu", "--enable-gpu", "--force-color-profile=srgb"] } } : {}),
        instances: [{ browser, viewport: { width: 1440, height: 900 } }],
      },
    },
  }
}

export default defineConfig({
  root,
  test: {
    projects: [
      { test: { name: "core", root, include: [here + "/core/**/*.test.ts"], environment: "node" } },
      engine("chromium"),
      engine("firefox"),
      engine("webkit"),
    ],
  },
})
