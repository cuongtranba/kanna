import { resolve } from "node:path"
import { defineConfig } from "vite-plus"
import { playwright } from "vite-plus/test/browser-playwright"

const root = resolve(import.meta.dirname, "..", "..")
const VIEWPORTS = [[390, 844], [768, 1024], [1440, 900]] as const
const ENGINES = ["chromium", "firefox", "webkit"] as const
const LIBRARIES = ["virtua", "legend"] as const
const PIXEL_RATIOS = [1, 2, 3] as const

export default defineConfig({
  root,
  test: {
    projects: LIBRARIES.flatMap((library) => PIXEL_RATIOS.map((dpr) => ({
      define: { "import.meta.env.VITE_KANNA_TRANSCRIPT_LIST": JSON.stringify(library) },
      optimizeDeps: { include: ["react", "react/jsx-dev-runtime", "react-dom", "react-dom/client", "@legendapp/list/react", "virtua", "vite-plus/test/browser"] },
      test: {
        name: `${library}-dpr${dpr}`,
        root,
        include: ["e2e/list/**/*.list.test.tsx"],
        browser: {
          enabled: true,
          headless: true,
          screenshotFailures: false,
          provider: playwright({ contextOptions: { deviceScaleFactor: dpr } }),
          instances: ENGINES.flatMap((browser) => VIEWPORTS.map(([width, height]) => ({ browser, name: `${library}-dpr${dpr}-${browser}-${width}`, viewport: { width, height } }))),
        },
      },
    }))),
  },
})
