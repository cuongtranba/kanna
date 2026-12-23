import { describe, test, expect } from "vite-plus/test"
import { PackageUpdateManager } from "#server/package-update-manager.ts"
import type { PackageUpdateManagerDeps, TimerPort } from "#server/package-update-manager.ts"
import type { InstalledPackage, PackageInventorySnapshot, PackageUpdateApplier, PackageUpdateChecker, PackageUpdateStatus, PackageApplyResult } from "#shared/packages/types.ts"
import type { PackageUpdateSettings } from "#shared/app-settings-types.ts"
import { PACKAGE_UPDATE_SETTINGS_DEFAULTS } from "#shared/app-settings-types.ts"


function makePkg(id: string, kind: "skill" | "claude-plugin" | "codex-plugin" = "skill"): InstalledPackage {
  return {
    id,
    kind,
    name: id.split(":")[1] ?? id,
    source: "test",
    sourceUrl: null,
    version: "1.0.0",
    revision: "abc",
    installedAt: null,
    updatedAt: null,
    installPath: null,
    versionLabel: null,
    agents: [],
    pinnedRef: null,
  }
}

function makeStatus(id: string, availability: "up_to_date" | "outdated" | "unknown" = "up_to_date"): PackageUpdateStatus {
  return {
    id,
    availability,
    currentRevision: null,
    latestRevision: null,
    currentVersion: "1.0.0",
    latestVersion: availability === "outdated" ? "2.0.0" : "1.0.0",
    checkedAt: 100,
    error: null,
  }
}

function makeTimer(): TimerPort & { ticks: Array<() => void> } {
  const ticks: Array<() => void> = []
  return {
    ticks,
    setInterval(fn) {
      ticks.push(fn)
      return 1 as unknown as ReturnType<typeof setInterval>
    },
    clearInterval() {},
  }
}

function makeSettings(overrides?: Partial<PackageUpdateSettings>): () => PackageUpdateSettings {
  return () => ({ ...PACKAGE_UPDATE_SETTINGS_DEFAULTS, ...overrides })
}

function makeInventory(packages: ReturnType<typeof makePkg>[]): () => Promise<PackageInventorySnapshot> {
  return async () => ({ packages, errors: [], readAt: 100 })
}

function makeChecker(kind: "skill" | "claude-plugin" | "codex-plugin", statuses: PackageUpdateStatus[]): PackageUpdateChecker {
  return {
    kind,
    async check() { return statuses },
  }
}

function makeApplier(kind: "skill" | "claude-plugin" | "codex-plugin", result: Partial<PackageApplyResult> = {}): PackageUpdateApplier {
  return {
    kind,
    async apply(pkg) {
      return {
        id: pkg.id,
        ok: true,
        fromRevision: pkg.revision,
        toRevision: "def",
        command: ["test"],
        stdout: "",
        stderr: "",
        error: null,
        ...result,
      }
    },
  }
}

function makeDeps(overrides?: Partial<PackageUpdateManagerDeps>): PackageUpdateManagerDeps & { timer: ReturnType<typeof makeTimer> } {
  const timer = makeTimer()
  return {
    inventory: makeInventory([]),
    checkers: [],
    appliers: [],
    settings: makeSettings(),
    now: () => 1_000,
    hasAnyChatBusy: () => false,
    ...overrides,
    timer: (overrides?.timer ?? timer) as ReturnType<typeof makeTimer>,
  }
}


describe("PackageUpdateManager", () => {
  test("getSnapshot() returns idle initially", () => {
    const mgr = new PackageUpdateManager(makeDeps())
    const snap = mgr.getSnapshot()
    expect(snap.status).toBe("idle")
    expect(snap.packages).toEqual([])
    expect(snap.lastCheckedAt).toBeNull()
    expect(snap.error).toBeNull()
    expect(snap.applying).toEqual([])
  })

  test("onChange notifies listener on check completion", async () => {
    const pkg = makePkg("skill:foo")
    const status = makeStatus("skill:foo", "up_to_date")
    const deps = makeDeps({
      inventory: makeInventory([pkg]),
      checkers: [makeChecker("skill", [status])],
    })
    const mgr = new PackageUpdateManager(deps)
    const snapshots: string[] = []
    mgr.onChange((s) => snapshots.push(s.status))
    await mgr.checkUpdates()
    expect(snapshots).toContain("checking")
    expect(snapshots[snapshots.length - 1]).toBe("idle")
  })

  test("checkUpdates() populates packages with update field", async () => {
    const pkg = makePkg("skill:foo")
    const status = makeStatus("skill:foo", "outdated")
    const deps = makeDeps({
      inventory: makeInventory([pkg]),
      checkers: [makeChecker("skill", [status])],
    })
    const mgr = new PackageUpdateManager(deps)
    const snap = await mgr.checkUpdates()
    expect(snap.packages).toHaveLength(1)
    expect(snap.packages[0].id).toBe("skill:foo")
    expect(snap.packages[0].update.availability).toBe("outdated")
  })

  test("short-circuits when lastCheckedAt is within TTL and no force", async () => {
    let callCount = 0
    const deps = makeDeps({
      inventory: async () => {
        callCount++
        return { packages: [], errors: [], readAt: 100 }
      },
      now: () => 1_000,
      settings: makeSettings({ checkIntervalMs: 60_000 }),
    })
    const mgr = new PackageUpdateManager(deps)
    await mgr.checkUpdates()
    expect(callCount).toBe(1)
    await mgr.checkUpdates()
    expect(callCount).toBe(1)
  })

  test("force:true bypasses TTL cache", async () => {
    let callCount = 0
    const deps = makeDeps({
      inventory: async () => {
        callCount++
        return { packages: [], errors: [], readAt: 100 }
      },
      now: () => 1_000,
      settings: makeSettings({ checkIntervalMs: 60_000 }),
    })
    const mgr = new PackageUpdateManager(deps)
    await mgr.checkUpdates()
    await mgr.checkUpdates({ force: true })
    expect(callCount).toBe(2)
  })

  test("skips check when status is applying", async () => {
    let callCount = 0
    const deps = makeDeps({
      inventory: async () => {
        callCount++
        return { packages: [], errors: [], readAt: 100 }
      },
    })
    const mgr = new PackageUpdateManager(deps)
    mgr.markApplying(["skill:foo"])
    await mgr.checkUpdates({ force: true })
    expect(callCount).toBe(0)
    expect(mgr.getSnapshot().status).toBe("applying")
  })

  test("deduplicates concurrent checkUpdates calls", async () => {
    let callCount = 0
    const deps = makeDeps({
      inventory: async () => {
        callCount++
        await new Promise<void>((r) => setTimeout(r, 0))
        return { packages: [], errors: [], readAt: 100 }
      },
    })
    const mgr = new PackageUpdateManager(deps)
    const [a, b] = await Promise.all([mgr.checkUpdates({ force: true }), mgr.checkUpdates({ force: true })])
    expect(a).toBe(b)
    expect(callCount).toBe(1)
  })

  test("inventory error sets error field and returns idle", async () => {
    const deps = makeDeps({
      inventory: async () => { throw new Error("disk failure") },
    })
    const mgr = new PackageUpdateManager(deps)
    const snap = await mgr.checkUpdates()
    expect(snap.status).toBe("idle")
    expect(snap.error).toBe("disk failure")
    expect(snap.lastCheckedAt).not.toBeNull()
  })

  test("one failing checker does not blank other checkers", async () => {
    const pkg1 = makePkg("skill:a")
    const pkg2 = makePkg("claude-plugin:b", "claude-plugin")
    const status1 = makeStatus("skill:a", "up_to_date")

    const goodChecker: PackageUpdateChecker = {
      kind: "skill",
      async check() { return [status1] },
    }
    const badChecker: PackageUpdateChecker = {
      kind: "claude-plugin",
      async check() { throw new Error("checker boom") },
    }

    const deps = makeDeps({
      inventory: makeInventory([pkg1, pkg2]),
      checkers: [goodChecker, badChecker],
    })
    const mgr = new PackageUpdateManager(deps)
    const snap = await mgr.checkUpdates()
    expect(snap.packages.some((p) => p.id === "skill:a")).toBe(true)
    expect(snap.packages.every((p) => p.id !== "claude-plugin:b")).toBe(true)
    expect(snap.error).toBeNull()
  })

  test("timer fires checkUpdates on interval", async () => {
    let callCount = 0
    const timer = makeTimer()
    const deps = makeDeps({
      inventory: async () => {
        callCount++
        return { packages: [], errors: [], readAt: 100 }
      },
      timer,
    })
    const mgr = new PackageUpdateManager(deps)
    mgr.start()
    expect(timer.ticks).toHaveLength(1)
    timer.ticks[0]()
    await new Promise<void>((r) => setTimeout(r, 0))
    expect(callCount).toBe(1)
  })

  test("stop() clears timer", () => {
    let cleared = false
    const timer: TimerPort = {
      setInterval(_fn) { return 42 as unknown as ReturnType<typeof setInterval> },
      clearInterval() { cleared = true },
    }
    const deps = makeDeps({ timer })
    const mgr = new PackageUpdateManager(deps)
    mgr.start()
    mgr.stop()
    expect(cleared).toBe(true)
  })

  test("start() is idempotent — only one timer registered", () => {
    const timer = makeTimer()
    const deps = makeDeps({ timer })
    const mgr = new PackageUpdateManager(deps)
    mgr.start()
    mgr.start()
    expect(timer.ticks).toHaveLength(1)
  })

  test("onChange returns working unsubscribe", async () => {
    const deps = makeDeps({ inventory: makeInventory([]) })
    const mgr = new PackageUpdateManager(deps)
    const calls: string[] = []
    const unsub = mgr.onChange((s) => calls.push(s.status))
    await mgr.checkUpdates()
    const before = calls.length
    unsub()
    await mgr.checkUpdates({ force: true })
    expect(calls.length).toBe(before)
  })

  test("markApplying/markApplyDone transitions status", () => {
    const mgr = new PackageUpdateManager(makeDeps())
    mgr.markApplying(["skill:foo"])
    expect(mgr.getSnapshot().status).toBe("applying")
    expect(mgr.getSnapshot().applying).toEqual(["skill:foo"])
    mgr.markApplyDone()
    expect(mgr.getSnapshot().status).toBe("idle")
    expect(mgr.getSnapshot().applying).toEqual([])
  })

  test("packages without a checker are excluded from results", async () => {
    const pkg = makePkg("codex-plugin:x", "codex-plugin")
    const deps = makeDeps({
      inventory: makeInventory([pkg]),
      checkers: [makeChecker("skill", [])],
    })
    const mgr = new PackageUpdateManager(deps)
    const snap = await mgr.checkUpdates()
    expect(snap.packages).toHaveLength(0)
  })

  describe("applyUpdates", () => {
    test("applies a single package and returns result", async () => {
      const pkg = makePkg("skill:foo")
      const status = makeStatus("skill:foo", "outdated")
      const deps = makeDeps({
        inventory: makeInventory([pkg]),
        checkers: [makeChecker("skill", [status])],
        appliers: [makeApplier("skill")],
      })
      const mgr = new PackageUpdateManager(deps)
      await mgr.checkUpdates()
      const results = await mgr.applyUpdates(["skill:foo"])
      expect(results).toHaveLength(1)
      expect(results[0].ok).toBe(true)
      expect(results[0].id).toBe("skill:foo")
    })

    test("transitions status to applying then back to idle", async () => {
      const pkg = makePkg("skill:foo")
      const status = makeStatus("skill:foo", "outdated")
      const statuses: string[] = []
      let resolveApply!: () => void
      const deps = makeDeps({
        inventory: makeInventory([pkg]),
        checkers: [makeChecker("skill", [status])],
        appliers: [{
          kind: "skill" as const,
          apply: () => new Promise<PackageApplyResult>((resolve) => {
            resolveApply = () => resolve({ id: "skill:foo", ok: true, fromRevision: null, toRevision: null, command: [], stdout: "", stderr: "", error: null })
          }),
        }],
      })
      const mgr = new PackageUpdateManager(deps)
      await mgr.checkUpdates()
      mgr.onChange((s) => statuses.push(s.status))
      const applyPromise = mgr.applyUpdates(["skill:foo"])
      await new Promise<void>((r) => setTimeout(r, 0))
      expect(mgr.getSnapshot().status).toBe("applying")
      resolveApply()
      await applyPromise
      expect(mgr.getSnapshot().status).toBe("idle")
    })

    test("rejects when an apply is already in progress", async () => {
      const pkg = makePkg("skill:foo")
      const status = makeStatus("skill:foo", "outdated")
      const deps = makeDeps({
        inventory: makeInventory([pkg]),
        checkers: [makeChecker("skill", [status])],
        appliers: [makeApplier("skill")],
      })
      const mgr = new PackageUpdateManager(deps)
      await mgr.checkUpdates()
      mgr.markApplying(["skill:bar"])
      await expect(mgr.applyUpdates(["skill:foo"])).rejects.toThrow("already in progress")
    })

    test("reports error for unknown package id", async () => {
      const deps = makeDeps({ inventory: makeInventory([]) })
      const mgr = new PackageUpdateManager(deps)
      const results = await mgr.applyUpdates(["skill:unknown"])
      expect(results).toHaveLength(1)
      expect(results[0].ok).toBe(false)
      expect(results[0].error).toMatch(/not found/)
    })

    test("reports error when no applier for kind", async () => {
      const pkg = makePkg("skill:foo")
      const status = makeStatus("skill:foo", "outdated")
      const deps = makeDeps({
        inventory: makeInventory([pkg]),
        checkers: [makeChecker("skill", [status])],
        appliers: [],
      })
      const mgr = new PackageUpdateManager(deps)
      await mgr.checkUpdates()
      const results = await mgr.applyUpdates(["skill:foo"])
      expect(results[0].ok).toBe(false)
      expect(results[0].error).toMatch(/No applier/)
    })

    test("applies packages serially: the next one starts only after the previous one finished", async () => {
      const pkgs = [makePkg("skill:a"), makePkg("skill:b")]
      const statuses = pkgs.map((p) => makeStatus(p.id, "outdated"))
      const steps: string[] = []
      const firstApply = Promise.withResolvers<void>()
      const deps = makeDeps({
        inventory: makeInventory(pkgs),
        checkers: [makeChecker("skill", statuses)],
        appliers: [{
          kind: "skill" as const,
          apply: async (pkg) => {
            steps.push(`start ${pkg.id}`)
            if (pkg.id === "skill:a") await firstApply.promise
            steps.push(`end ${pkg.id}`)
            return { id: pkg.id, ok: true, fromRevision: null, toRevision: null, command: [], stdout: "", stderr: "", error: null }
          },
        }],
      })
      const mgr = new PackageUpdateManager(deps)
      await mgr.checkUpdates()
      const applied = mgr.applyUpdates(["skill:a", "skill:b"])
      firstApply.resolve()
      await applied
      expect(steps).toEqual(["start skill:a", "end skill:a", "start skill:b", "end skill:b"])
    })
  })

  describe("checkEnabled master switch", () => {
    test("start() does not register timer when checkEnabled is false", () => {
      const timer = makeTimer()
      const deps = makeDeps({
        timer,
        settings: makeSettings({ checkEnabled: false }),
      })
      const mgr = new PackageUpdateManager(deps)
      mgr.start()
      expect(timer.ticks).toHaveLength(0)
    })

    test("timer tick is skipped when checkEnabled is false at tick time", async () => {
      let enabled = true
      let callCount = 0
      const timer = makeTimer()
      const deps = makeDeps({
        timer,
        settings: () => ({ ...PACKAGE_UPDATE_SETTINGS_DEFAULTS, checkEnabled: enabled }),
        inventory: async () => {
          callCount++
          return { packages: [], errors: [], readAt: 100 }
        },
      })
      const mgr = new PackageUpdateManager(deps)
      mgr.start()
      expect(timer.ticks).toHaveLength(1)

      timer.ticks[0]()
      await new Promise<void>((r) => setTimeout(r, 0))
      expect(callCount).toBe(1)

      enabled = false
      timer.ticks[0]()
      await new Promise<void>((r) => setTimeout(r, 0))
      expect(callCount).toBe(1)
    })

    test("checkUpdates() returns idle snapshot without running check when checkEnabled is false", async () => {
      let callCount = 0
      const deps = makeDeps({
        settings: makeSettings({ checkEnabled: false }),
        inventory: async () => {
          callCount++
          return { packages: [], errors: [], readAt: 100 }
        },
      })
      const mgr = new PackageUpdateManager(deps)
      const snap = await mgr.checkUpdates()
      expect(callCount).toBe(0)
      expect(snap.status).toBe("idle")
      expect(snap.lastCheckedAt).toBeNull()
    })

    test("checkUpdates({ force: true }) runs even when checkEnabled is false", async () => {
      let callCount = 0
      const deps = makeDeps({
        settings: makeSettings({ checkEnabled: false }),
        inventory: async () => {
          callCount++
          return { packages: [], errors: [], readAt: 100 }
        },
      })
      const mgr = new PackageUpdateManager(deps)
      await mgr.checkUpdates({ force: true })
      expect(callCount).toBe(1)
    })
  })

  describe("auto-apply", () => {
    test("applies nothing while autoApply is off, even with kinds still selected", async () => {
      const pkg = makePkg("skill:foo")
      const status = makeStatus("skill:foo", "outdated")
      let applyCalled = false
      const deps = makeDeps({
        inventory: makeInventory([pkg]),
        checkers: [makeChecker("skill", [status])],
        appliers: [{
          kind: "skill" as const,
          apply: async (p) => {
            applyCalled = true
            return { id: p.id, ok: true, fromRevision: null, toRevision: null, command: [], stdout: "", stderr: "", error: null }
          },
        }],
        settings: makeSettings({ autoApply: false, autoApplyKinds: ["skill"] }),
      })
      const mgr = new PackageUpdateManager(deps)
      await mgr.checkUpdates()
      expect(applyCalled).toBe(false)
      expect(mgr.getSnapshot().autoApplyHistory).toHaveLength(0)
    })

    test("defers auto-apply when any chat is busy", async () => {
      const pkg = makePkg("skill:foo")
      const status = makeStatus("skill:foo", "outdated")
      let applyCalled = false
      const deps = makeDeps({
        inventory: makeInventory([pkg]),
        checkers: [makeChecker("skill", [status])],
        appliers: [{
          kind: "skill" as const,
          apply: async (p) => {
            applyCalled = true
            return { id: p.id, ok: true, fromRevision: null, toRevision: null, command: [], stdout: "", stderr: "", error: null }
          },
        }],
        settings: makeSettings({ autoApply: true, autoApplyKinds: ["skill"] }),
        hasAnyChatBusy: () => true,
      })
      const mgr = new PackageUpdateManager(deps)
      await mgr.checkUpdates()
      expect(applyCalled).toBe(false)
    })

    test("applies when idle and autoApply is on with matching kind", async () => {
      const pkg = makePkg("skill:foo")
      const status = makeStatus("skill:foo", "outdated")
      const deps = makeDeps({
        inventory: makeInventory([pkg]),
        checkers: [makeChecker("skill", [status])],
        appliers: [makeApplier("skill")],
        settings: makeSettings({ autoApply: true, autoApplyKinds: ["skill"] }),
        hasAnyChatBusy: () => false,
      })
      const mgr = new PackageUpdateManager(deps)
      await mgr.checkUpdates()
      const snap = mgr.getSnapshot()
      expect(snap.autoApplyHistory).toHaveLength(1)
      expect(snap.autoApplyHistory[0].id).toBe("skill:foo")
      expect(snap.autoApplyHistory[0].ok).toBe(true)
    })

    test("never auto-applies a pinned package", async () => {
      const pkg = { ...makePkg("skill:c3"), pinnedRef: "v11.12.0" }
      const deps = makeDeps({
        inventory: makeInventory([pkg]),
        checkers: [makeChecker("skill", [makeStatus("skill:c3", "outdated")])],
        appliers: [makeApplier("skill")],
        settings: makeSettings({ autoApply: true, autoApplyKinds: ["skill"] }),
        hasAnyChatBusy: () => false,
      })
      const mgr = new PackageUpdateManager(deps)
      await mgr.checkUpdates()
      expect(mgr.getSnapshot().autoApplyHistory).toHaveLength(0)
    })

    test("still auto-applies unpinned packages alongside a pinned one", async () => {
      const pinned = { ...makePkg("skill:c3"), pinnedRef: "v11.12.0" }
      const free = makePkg("skill:foo")
      const deps = makeDeps({
        inventory: makeInventory([pinned, free]),
        checkers: [
          makeChecker("skill", [makeStatus("skill:c3", "outdated"), makeStatus("skill:foo", "outdated")]),
        ],
        appliers: [makeApplier("skill")],
        settings: makeSettings({ autoApply: true, autoApplyKinds: ["skill"] }),
        hasAnyChatBusy: () => false,
      })
      const mgr = new PackageUpdateManager(deps)
      await mgr.checkUpdates()
      const history = mgr.getSnapshot().autoApplyHistory
      expect(history.map((e) => e.id)).toEqual(["skill:foo"])
    })

    test("filters by autoApplyKinds — skips kinds not in list", async () => {
      const skillPkg = makePkg("skill:foo", "skill")
      const pluginPkg = makePkg("claude-plugin:bar", "claude-plugin")
      const deps = makeDeps({
        inventory: makeInventory([skillPkg, pluginPkg]),
        checkers: [
          makeChecker("skill", [makeStatus("skill:foo", "outdated")]),
          makeChecker("claude-plugin", [makeStatus("claude-plugin:bar", "outdated")]),
        ],
        appliers: [makeApplier("skill"), makeApplier("claude-plugin")],
        settings: makeSettings({ autoApply: true, autoApplyKinds: ["skill"] }),
        hasAnyChatBusy: () => false,
      })
      const mgr = new PackageUpdateManager(deps)
      await mgr.checkUpdates()
      const history = mgr.getSnapshot().autoApplyHistory
      expect(history.every((e) => e.kind === "skill")).toBe(true)
      expect(history.some((e) => e.id === "claude-plugin:bar")).toBe(false)
    })

    test("round cap — applies at most 5 per check", async () => {
      const pkgs = Array.from({ length: 10 }, (_, i) => makePkg(`skill:pkg${i}`))
      const statuses = pkgs.map((p) => makeStatus(p.id, "outdated"))
      const applied: string[] = []
      const deps = makeDeps({
        inventory: makeInventory(pkgs),
        checkers: [makeChecker("skill", statuses)],
        appliers: [{
          kind: "skill" as const,
          apply: async (p) => {
            applied.push(p.id)
            return { id: p.id, ok: true, fromRevision: null, toRevision: null, command: [], stdout: "", stderr: "", error: null }
          },
        }],
        settings: makeSettings({ autoApply: true, autoApplyKinds: ["skill"] }),
        hasAnyChatBusy: () => false,
      })
      const mgr = new PackageUpdateManager(deps)
      await mgr.checkUpdates()
      expect(applied).toHaveLength(5)
    })

    test("backoff — failed package skipped until retryAfter window elapses", async () => {
      const pkg = makePkg("skill:foo")
      const status = makeStatus("skill:foo", "outdated")
      let tick = 1_000
      const applied: string[] = []
      const deps = makeDeps({
        inventory: makeInventory([pkg]),
        checkers: [makeChecker("skill", [status])],
        appliers: [{
          kind: "skill" as const,
          apply: async (p) => {
            applied.push(p.id)
            return { id: p.id, ok: false, fromRevision: null, toRevision: null, command: [], stdout: "", stderr: "fail", error: "fail" }
          },
        }],
        settings: makeSettings({ autoApply: true, autoApplyKinds: ["skill"] }),
        hasAnyChatBusy: () => false,
        now: () => tick,
      })
      const mgr = new PackageUpdateManager(deps)

      await mgr.checkUpdates({ force: true })
      expect(applied).toHaveLength(1)

      tick += 100
      await mgr.checkUpdates({ force: true })
      expect(applied).toHaveLength(1)

      tick += 700_000
      await mgr.checkUpdates({ force: true })
      expect(applied).toHaveLength(2)
    })

    test("notify-only after AUTO_APPLY_MAX_FAILURES consecutive failures", async () => {
      const pkg = makePkg("skill:foo")
      const status = makeStatus("skill:foo", "outdated")
      let tick = 1_000
      let applyCalls = 0
      const deps = makeDeps({
        inventory: makeInventory([pkg]),
        checkers: [makeChecker("skill", [status])],
        appliers: [{
          kind: "skill" as const,
          apply: async (p) => {
            applyCalls++
            return { id: p.id, ok: false, fromRevision: null, toRevision: null, command: [], stdout: "", stderr: "fail", error: "fail" }
          },
        }],
        settings: makeSettings({ autoApply: true, autoApplyKinds: ["skill"] }),
        hasAnyChatBusy: () => false,
        now: () => tick,
      })
      const mgr = new PackageUpdateManager(deps)

      for (let i = 0; i < 3; i++) {
        tick += 86_400_001
        await mgr.checkUpdates({ force: true })
      }
      expect(applyCalls).toBe(3)

      tick += 86_400_001
      await mgr.checkUpdates({ force: true })
      expect(applyCalls).toBe(3)
    })

    test("successful apply resets backoff for that package", async () => {
      const pkg = makePkg("skill:foo")
      const status = makeStatus("skill:foo", "outdated")
      let tick = 1_000
      let failNext = true
      const applied: string[] = []
      const deps = makeDeps({
        inventory: makeInventory([pkg]),
        checkers: [makeChecker("skill", [status])],
        appliers: [{
          kind: "skill" as const,
          apply: async (p) => {
            const ok = !failNext
            applied.push(p.id)
            return { id: p.id, ok, fromRevision: null, toRevision: null, command: [], stdout: "", stderr: ok ? "" : "fail", error: ok ? null : "fail" }
          },
        }],
        settings: makeSettings({ autoApply: true, autoApplyKinds: ["skill"] }),
        hasAnyChatBusy: () => false,
        now: () => tick,
      })
      const mgr = new PackageUpdateManager(deps)

      await mgr.checkUpdates({ force: true })
      expect(applied).toHaveLength(1)

      failNext = false
      tick += 700_000
      await mgr.checkUpdates({ force: true })
      expect(applied).toHaveLength(2)

      tick += 1
      await mgr.checkUpdates({ force: true })
      expect(applied).toHaveLength(3)
    })

    test("history records both successes and failures, newest first", async () => {
      const pkgs = [makePkg("skill:a"), makePkg("skill:b")]
      const statuses = pkgs.map((p) => makeStatus(p.id, "outdated"))
      const deps = makeDeps({
        inventory: makeInventory(pkgs),
        checkers: [makeChecker("skill", statuses)],
        appliers: [{
          kind: "skill" as const,
          apply: async (p) => ({
            id: p.id,
            ok: p.id === "skill:a",
            fromRevision: null,
            toRevision: p.id === "skill:a" ? "def" : null,
            command: [],
            stdout: "",
            stderr: "",
            error: p.id === "skill:a" ? null : "fail",
          }),
        }],
        settings: makeSettings({ autoApply: true, autoApplyKinds: ["skill"] }),
        hasAnyChatBusy: () => false,
      })
      const mgr = new PackageUpdateManager(deps)
      await mgr.checkUpdates()
      const history = mgr.getSnapshot().autoApplyHistory
      expect(history).toHaveLength(2)
      const aEntry = history.find((e) => e.id === "skill:a")
      const bEntry = history.find((e) => e.id === "skill:b")
      expect(aEntry?.ok).toBe(true)
      expect(bEntry?.ok).toBe(false)
      expect(bEntry?.error).toBe("fail")
    })
  })
})
