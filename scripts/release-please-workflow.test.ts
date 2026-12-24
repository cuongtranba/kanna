import { describe, expect, it } from "vite-plus/test"


const WORKFLOW_PATH = new URL("../.github/workflows/release-please.yml", import.meta.url)

type Job = {
  if?: string
  concurrency?: { group?: string; "cancel-in-progress"?: boolean }
  needs?: string | string[]
  permissions?: Record<string, string>
  with?: Record<string, unknown>
  steps?: Array<{ uses?: string; run?: string; with?: Record<string, unknown>; env?: Record<string, string> }>
}
type Workflow = {
  concurrency?: { group?: string; "cancel-in-progress"?: boolean }
  on: { workflow_dispatch?: { inputs?: Record<string, { required?: boolean; type?: string }> } }
  jobs: Record<string, Job>
}

const workflow = Bun.YAML.parse(await Bun.file(WORKFLOW_PATH).text()) as Workflow

function evaluate(expression: string, context: Record<string, unknown>): unknown {
  const source = expression
    .replace(/\$\{\{|\}\}/g, "")
    .replace(/[A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)+/g, (path) => {
      const [root, ...rest] = path.split(".")
      return root + rest.map((segment) => `?.[${JSON.stringify(segment)}]`).join("")
    })
    .replace(/==/g, "===")

  const names = Object.keys(context)
  const evaluator = new Function(...names, `"use strict"; return (${source})`)
  const result = evaluator(...names.map((name) => context[name]))
  return result ?? ""
}

const pushEvent = (releaseCreated: boolean) => ({
  github: { event_name: "push", sha: "deadbeef" },
  inputs: {},
  needs: { "release-please": { outputs: { release_created: String(releaseCreated) } } },
  cancelled: () => false,
  success: () => true,
})

const dispatchEvent = (tag: string) => ({
  github: { event_name: "workflow_dispatch", sha: "deadbeef" },
  inputs: { tag },
  needs: { "release-please": { outputs: {} } },
  cancelled: () => false,
  success: () => true,
})

const releaseRuns = (context: Record<string, unknown>) =>
  Boolean(evaluate(workflow.jobs["server-build"].if ?? "true", context))

const afterBuild = (event: ReturnType<typeof pushEvent> | ReturnType<typeof dispatchEvent>, build: string, result: string) => ({
  ...event,
  needs: { "release-please": event.needs["release-please"], [build]: { result } },
})

describe("release-please workflow", () => {
  it("exposes a manual trigger that takes the tag to publish", () => {
    const tag = workflow.on.workflow_dispatch?.inputs?.tag
    expect(tag).toBeDefined()
    expect(tag?.required).toBe(true)
  })

  it("releases when a push actually cut a release", () => {
    expect(releaseRuns(pushEvent(true))).toBe(true)
  })

  it("stays idle on a push that cut no release", () => {
    expect(releaseRuns(pushEvent(false))).toBe(false)
  })

  it("releases on manual dispatch even though release-please was skipped", () => {
    expect(releaseRuns(dispatchEvent("v1.32.0"))).toBe(true)
  })

  it("publishes to npm only after every platform's server was built and verified", () => {
    const { needs, if: gate = "true" } = workflow.jobs.publish
    expect(needs).toEqual(["release-please", "server-build"])
    expect(Boolean(evaluate(gate, afterBuild(pushEvent(true), "server-build", "success")))).toBe(true)
    expect(Boolean(evaluate(gate, afterBuild(dispatchEvent("v1.32.0"), "server-build", "success")))).toBe(true)
    expect(Boolean(evaluate(gate, afterBuild(pushEvent(true), "server-build", "failure")))).toBe(false)
    expect(Boolean(evaluate(gate, afterBuild(pushEvent(false), "server-build", "skipped")))).toBe(false)
  })

  it("never re-cuts a release on manual dispatch", () => {
    const gate = workflow.jobs["release-please"].if ?? "true"
    expect(Boolean(evaluate(gate, dispatchEvent("v1.32.0")))).toBe(false)
    expect(Boolean(evaluate(gate, pushEvent(true)))).toBe(true)
  })

  it("checks out the requested tag on dispatch and the pushed commit otherwise", () => {
    const checkout = workflow.jobs.publish.steps?.find((step) => step.uses?.startsWith("actions/checkout"))
    const ref = String(checkout?.with?.ref ?? "")
    expect(ref).not.toBe("")
    expect(evaluate(ref, dispatchEvent("v1.32.0"))).toBe("v1.32.0")
    expect(evaluate(ref, pushEvent(true))).toBe("deadbeef")
  })

  it("cancels a still-running release-please pass when a newer push arrives, so a stale read of main cannot land", () => {
    const concurrency = workflow.jobs["release-please"].concurrency
    expect(concurrency?.group).toContain("release-please")
    expect(concurrency?.["cancel-in-progress"]).toBe(true)
  })

  it("never cancels a publish, which would strand a tagged release unpublished", () => {
    expect(workflow.concurrency?.["cancel-in-progress"]).not.toBe(true)
    expect(workflow.jobs.publish.concurrency?.["cancel-in-progress"]).not.toBe(true)
  })

  it("uploads the beacon binaries only after every platform built and verified its own", () => {
    const job = workflow.jobs["beacon-binaries"]
    expect(job.permissions).toEqual({ contents: "write" })

    const gate = job.if ?? "true"
    expect(Boolean(evaluate(gate, afterBuild(pushEvent(true), "beacon-build", "success")))).toBe(true)
    expect(Boolean(evaluate(gate, afterBuild(dispatchEvent("v1.32.0"), "beacon-build", "success")))).toBe(true)
    expect(Boolean(evaluate(gate, afterBuild(pushEvent(true), "beacon-build", "failure")))).toBe(false)
    expect(Boolean(evaluate(gate, afterBuild(pushEvent(false), "beacon-build", "skipped")))).toBe(false)
  })

  it.each(["server-build", "beacon-build"])("runs %s from the released commit, on the release gate", (name) => {
    const job = workflow.jobs[name]
    expect(job.if).toBe(workflow.jobs["server-build"].if)
    const ref = String(job.with?.ref ?? "")
    expect(evaluate(ref, dispatchEvent("v1.32.0"))).toBe("v1.32.0")
    expect(evaluate(ref, pushEvent(true))).toBe("deadbeef")
  })

  it("takes the upload tag from the dispatch or the release", () => {
    const upload = workflow.jobs["beacon-binaries"].steps?.find((step) => step.run?.includes("gh release upload"))
    expect(upload?.run).toContain("--clobber")
    const tag = String(upload?.env?.TAG ?? "")
    expect(evaluate(tag, dispatchEvent("v1.32.0"))).toBe("v1.32.0")
    const released = { ...pushEvent(true), needs: { "release-please": { outputs: { tag_name: "v1.60.0" } } } }
    expect(evaluate(tag, released)).toBe("v1.60.0")
    expect(upload?.env?.GH_TOKEN).toBe("${{ secrets.GITHUB_TOKEN }}")
  })

  it("builds the Windows 7 beacon in its own job, on the release gate, with Go 1.20", () => {
    const job = workflow.jobs["beacon-win7"]
    expect(job).toBeDefined()
    expect(job.needs).toBe("release-please")
    expect(job.permissions).toEqual({ contents: "write" })
    expect(job.if).toBe(workflow.jobs["server-build"].if)

    const gate = job.if ?? "true"
    expect(Boolean(evaluate(gate, pushEvent(true)))).toBe(true)
    expect(Boolean(evaluate(gate, pushEvent(false)))).toBe(false)
    expect(Boolean(evaluate(gate, dispatchEvent("v1.32.0")))).toBe(true)

    const checkout = job.steps?.find((step) => step.uses?.startsWith("actions/checkout"))
    expect(evaluate(String(checkout?.with?.ref ?? ""), dispatchEvent("v1.32.0"))).toBe("v1.32.0")

    const setupGo = job.steps?.find((step) => step.uses?.startsWith("actions/setup-go"))
    expect(setupGo?.with?.["go-version"]).toBe("1.20.14")
  })

  it("builds all four Windows 7 assets with their own checksum file and uploads them to the release", () => {
    const job = workflow.jobs["beacon-win7"]
    const build = (job.steps ?? []).map((step) => step.run ?? "").join("\n")
    for (const asset of ["kanna-beacon-win7-", "kanna-beacon-tray-win7-"]) {
      expect(build).toContain(`${asset}$label.exe`)
    }
    expect(build).toContain("amd64:x64")
    expect(build).toContain("386:x86")
    expect(build).toContain("-H=windowsgui")
    expect(build).toContain("internal/version.Version=${version}")
    expect(build).toContain("> SHA256SUMS-win7")
    expect(build).not.toMatch(/>\s*SHA256SUMS\s*$/m)

    const upload = job.steps?.find((step) => step.run?.includes("gh release upload"))
    expect(upload?.run).toContain("dist-beacon-win7/*")
    expect(upload?.run).toContain("--clobber")
    const tag = String(upload?.env?.TAG ?? "")
    expect(evaluate(tag, dispatchEvent("v1.32.0"))).toBe("v1.32.0")
    const released = { ...pushEvent(true), needs: { "release-please": { outputs: { tag_name: "v1.60.0" } } } }
    expect(evaluate(tag, released)).toBe("v1.60.0")
    expect(upload?.env?.GH_TOKEN).toBe("${{ secrets.GITHUB_TOKEN }}")
  })
})
