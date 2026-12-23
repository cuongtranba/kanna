import { join, resolve } from "node:path"
import { defineConfig } from "vite-plus"
import { playwright } from "vite-plus/test/browser-playwright"
import { visualCommands } from "#e2e/visual/commands.ts"

const root = resolve(import.meta.dirname, "..", "..")
const output = join(root, "e2e", ".output", "visual")
const overlayScrollbars = process.platform === "darwin" ? { executablePath: join(import.meta.dirname, "overlay-scrollbars.sh") } : {}

const STRICT = {
  comparatorName: "pixelmatch",
  comparatorOptions: { threshold: 0, includeAA: true, allowedMismatchedPixels: 0, allowedMismatchedPixelRatio: 0 },
  timeout: 10_000,
} as const

function browser(resolveScreenshotPath?: (data: { arg: string; ext: string; testFileDirectory: string }) => string) {
  return {
    enabled: true,
    headless: true,
    provider: playwright({ launchOptions: { ...overlayScrollbars, args: ["--force-color-profile=srgb", "--disable-gpu", "--disable-partial-raster", "--disable-skia-runtime-opts"] }, contextOptions: { deviceScaleFactor: 1, colorScheme: "light", reducedMotion: "no-preference", locale: "en-US", timezoneId: "UTC" } }),
    instances: [{ browser: "chromium" as const, viewport: { width: 1920, height: 1080 } }],
    commands: visualCommands,
    screenshotFailures: false,
    expect: {
      toMatchScreenshot: {
        ...STRICT,
        resolveDiffPath: ({ arg, ext, testFileName, browserName, platform }: { arg: string; ext: string; testFileName: string; browserName: string; platform: string }) => join(output, testFileName, arg + "-" + browserName + "-" + platform + ext),
        ...(resolveScreenshotPath ? { resolveScreenshotPath } : {}),
      },
    },
  }
}

export default defineConfig({
  root,
  test: {
    attachmentsDir: join(output, "attachments"),
    projects: [
      {
        test: {
          name: "layout",
          root,
          include: ["e2e/visual/layout/**/*.vrt.test.ts"],
          fileParallelism: false,
          browser: browser(),
        },
      },
      {
        test: {
          name: "regression",
          root,
          include: ["e2e/visual/regression/**/*.vrt.test.ts"],
          globalSetup: ["e2e/visual/global-setup.ts"],
          testTimeout: 120_000,
          hookTimeout: 600_000,
          fileParallelism: false,
          browser: browser(),
        },
      },
      {
        test: {
          name: "parity",
          root,
          include: ["e2e/visual/parity/**/*.vrt.test.ts"],
          globalSetup: ["e2e/visual/global-setup.ts", "e2e/visual/reference-setup.ts"],
          testTimeout: 120_000,
          hookTimeout: 600_000,
          fileParallelism: false,
          browser: browser(({ arg, ext, testFileDirectory }) => join(testFileDirectory, "__reference__", arg + ext)),
        },
      },
    ],
  },
})
