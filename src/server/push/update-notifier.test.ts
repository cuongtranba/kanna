import { expect, test } from "vite-plus/test"
import { startUpdateNotifier } from "#server/push/update-notifier.ts"
import { UpdateManager } from "#server/update-manager.ts"

test("regression: an update is announced with no browser open, and not after shutdown", async () => {
  let latestVersion = "1.1.0"
  const updates = new UpdateManager({
    currentVersion: "1.0.0",
    checker: { check: async () => ({ latestVersion, updateAvailable: true }) },
    reloader: { reload: async () => {} },
  })
  const announced: string[] = []
  const shutdown: Array<() => void | Promise<void>> = []
  let check = () => {}
  startUpdateNotifier({
    updates,
    push: { notifyUpdate: async (version) => { announced.push(version) } },
    lifetime: { defer: (_phase, close) => { shutdown.push(close) } },
    every: (run) => {
      check = run
      return () => {}
    },
  })

  check()
  await updates.checkForUpdates()
  expect(announced).toEqual(["1.1.0"])

  for (const close of shutdown) await close()
  latestVersion = "1.2.0"
  await updates.checkForUpdates({ force: true })
  expect(announced).toEqual(["1.1.0"])
})
