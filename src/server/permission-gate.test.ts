import { describe, expect, test } from "vite-plus/test"
import { policy } from "#server/permission-gate.ts"
import { POLICY_DEFAULT, type ChatPermissionPolicy } from "#shared/permission-policy.ts"
import type { BeaconConfig } from "#shared/beacon-config.ts"
import { beaconScriptHash } from "#server/beacon-crypto.ts"
import { DEFAULT_BEACON_SCOPE, type BeaconScope } from "#shared/beacon-scope.ts"
import type { JsonObject } from "#shared/json.ts"

const AUTO_ALLOW_POLICY: ChatPermissionPolicy = { ...POLICY_DEFAULT, defaultAction: "auto-allow" }
const CAT_ALLOWED_POLICY: ChatPermissionPolicy = { ...AUTO_ALLOW_POLICY, bash: { autoAllowVerbs: ["cat"] } }
const WEBFETCH = { toolName: "mcp__kanna__webfetch", args: { url: "https://example.com" } }
const BASH_RM = { toolName: "mcp__kanna__bash", args: { command: "rm -rf /" } }

describe("policy.evaluate basics", () => {
  test.each([
    ["defaultAction 'ask' → ask verdict", { ...WEBFETCH, chatPolicy: POLICY_DEFAULT, verdict: "ask", reason: "" }],
    ["defaultAction 'auto-allow' → auto-allow verdict", { ...WEBFETCH, chatPolicy: AUTO_ALLOW_POLICY, verdict: "auto-allow", reason: "" }],
    ["toolDenyList regex match → auto-deny with reason", { ...BASH_RM, chatPolicy: POLICY_DEFAULT, verdict: "auto-deny", reason: "denylist" }],
    ["deny-list overrides defaultAction auto-allow", { ...BASH_RM, chatPolicy: AUTO_ALLOW_POLICY, verdict: "auto-deny", reason: "" }],
  ])("%s", (_title, { toolName, args, chatPolicy, verdict, reason }) => {
    const result = policy.evaluate({ toolName, args, chatPolicy, cwd: "/tmp" })
    expect(result.verdict).toBe(verdict)
    expect(result.reason ?? "").toContain(reason)
  })
})

describe("bash arg parsing", () => {
  test.each([
    ["plain `ls` → auto-allow", { command: "ls", verdict: "auto-allow", reason: "" }],
    ["`cat ~/.ssh/id_rsa` → auto-deny (readPathDeny)", { command: "cat ~/.ssh/id_rsa", verdict: "auto-deny", reason: "readPathDeny" }],
    ["`cat ~/.claude/.credentials.json` → auto-deny", { command: "cat ~/.claude/.credentials.json", verdict: "auto-deny", reason: "" }],
    ["pipe `ls | grep foo` → ask (downgrades)", { command: "ls | grep foo", verdict: "ask", reason: "" }],
    ["subshell `cat $(echo ~/.ssh/id_rsa)` → ask", { command: "cat $(echo ~/.ssh/id_rsa)", verdict: "ask", reason: "" }],
    ["env-prefix `FOO=bar ls` → ask", { command: "FOO=bar ls", verdict: "ask", reason: "" }],
    ["chain `ls && rm file` → ask", { command: "ls && rm file", verdict: "ask", reason: "" }],
    ["`git status` (multi-word verb in autoAllowVerbs) → auto-allow", { command: "git status", verdict: "auto-allow", reason: "" }],
    ["unrecognized verb → ask", { command: "curl https://example.com", verdict: "ask", reason: "" }],
  ])("%s", (_title, { command, verdict, reason }) => {
    const v = policy.evaluate({ toolName: "mcp__kanna__bash", args: { command }, chatPolicy: POLICY_DEFAULT, cwd: "/tmp/project" })
    expect(v.verdict).toBe(verdict)
    expect(v.reason ?? "").toContain(reason)
  })
})

describe("path-deny for read/edit/write tools", () => {
  test.each([
    ["mcp__kanna__read path in readPathDeny → auto-deny", { toolName: "mcp__kanna__read", args: { path: "~/.ssh/id_rsa" }, verdict: "auto-deny", reason: "readPathDeny" }],
    ["mcp__kanna__read non-sensitive path → falls through to default", { toolName: "mcp__kanna__read", args: { path: "/tmp/project/src/foo.ts" }, verdict: "ask", reason: "" }],
    ["mcp__kanna__write path in writePathDeny → auto-deny", { toolName: "mcp__kanna__write", args: { path: "/etc/passwd", content: "x" }, verdict: "auto-deny", reason: "writePathDeny" }],
    ["mcp__kanna__edit path in writePathDeny → auto-deny", { toolName: "mcp__kanna__edit", args: { path: "~/.aws/credentials", oldString: "a", newString: "b" }, verdict: "auto-deny", reason: "writePathDeny" }],
    ["mcp__kanna__glob with deny-matching path → auto-deny", { toolName: "mcp__kanna__glob", args: { path: "~/.ssh/" }, verdict: "auto-deny", reason: "" }],
  ])("%s", (_title, { toolName, args, verdict, reason }) => {
    const v = policy.evaluate({ toolName, args, chatPolicy: POLICY_DEFAULT, cwd: "/tmp/project" })
    expect(v.verdict).toBe(verdict)
    expect(v.reason ?? "").toContain(reason)
  })
})

describe("regex try/catch guard", () => {
  test("malformed pattern in bash denyList → skipped, returns default verdict instead of throwing", () => {
    const result = policy.evaluate({
      toolName: "mcp__kanna__bash",
      args: { command: "ls" },
      chatPolicy: {
        ...POLICY_DEFAULT,
        toolDenyList: [
          { tool: "mcp__kanna__bash", pattern: "[" },
        ],
      },
      cwd: "/tmp/project",
    })
    expect(result.verdict).toBe("auto-allow")
  })

  test("malformed pattern in non-bash denyList → skipped, returns default verdict instead of throwing", () => {
    const result = policy.evaluate({
      toolName: "mcp__kanna__webfetch",
      args: { url: "https://example.com" },
      chatPolicy: {
        ...POLICY_DEFAULT,
        toolDenyList: [
          { tool: "mcp__kanna__webfetch", pattern: "[" },
        ],
        defaultAction: "auto-allow",
      },
      cwd: "/tmp/project",
    })
    expect(result.verdict).toBe("auto-allow")
  })

  test("malformed pattern in non-bash allowList → skipped, falls to default action", () => {
    const result = policy.evaluate({
      toolName: "mcp__kanna__webfetch",
      args: { url: "https://example.com" },
      chatPolicy: {
        ...POLICY_DEFAULT,
        toolAllowList: [
          { tool: "mcp__kanna__webfetch", pattern: "[" },
        ],
        defaultAction: "ask",
      },
      cwd: "/tmp/project",
    })
    expect(result.verdict).toBe("ask")
  })
})

describe("policy.evaluate restrictedAllowedPaths", () => {
  const docsOnly = ["/repo/kanna/docs"]

  test.each([
    ["read inside root passes", { toolName: "mcp__kanna__read", args: { path: "docs/foo.md" }, chatPolicy: AUTO_ALLOW_POLICY, restrictedAllowedPaths: docsOnly, verdict: "auto-allow", reason: "" }],
    ["read outside root → auto-deny restrictedAllowedPaths", { toolName: "mcp__kanna__read", args: { path: "../other/secret.txt" }, chatPolicy: AUTO_ALLOW_POLICY, restrictedAllowedPaths: docsOnly, verdict: "auto-deny", reason: "restrictedAllowedPaths" }],
    ["write outside root → auto-deny", { toolName: "mcp__kanna__edit", args: { path: "/etc/passwd" }, chatPolicy: AUTO_ALLOW_POLICY, restrictedAllowedPaths: docsOnly, verdict: "auto-deny", reason: "restrictedAllowedPaths" }],
    ["bash path arg outside root → auto-deny", { toolName: "mcp__kanna__bash", args: { command: "cat /etc/passwd" }, chatPolicy: CAT_ALLOWED_POLICY, restrictedAllowedPaths: docsOnly, verdict: "auto-deny", reason: "restrictedAllowedPaths" }],
    ["bash path arg inside root passes", { toolName: "mcp__kanna__bash", args: { command: "cat docs/readme.md" }, chatPolicy: CAT_ALLOWED_POLICY, restrictedAllowedPaths: docsOnly, verdict: "auto-allow", reason: "" }],
    ["multiple roots: pass when path matches any root", { toolName: "mcp__kanna__read", args: { path: "wiki/guide.md" }, chatPolicy: AUTO_ALLOW_POLICY, restrictedAllowedPaths: ["/repo/kanna/docs", "/repo/kanna/wiki"], verdict: "auto-allow", reason: "" }],
    ["no restriction (undefined) falls back to legacy chat-level deny", { toolName: "mcp__kanna__read", args: { path: "../other/secret.txt" }, chatPolicy: AUTO_ALLOW_POLICY, restrictedAllowedPaths: undefined, verdict: "auto-allow", reason: "" }],
  ])("%s", (_title, { toolName, args, chatPolicy, restrictedAllowedPaths, verdict, reason }) => {
    const v = policy.evaluate({ toolName, args, chatPolicy, cwd: "/repo/kanna", restrictedAllowedPaths })
    expect(v.verdict).toBe(verdict)
    expect(v.reason ?? "").toMatch(reason)
  })
})

describe("policy.evaluate beacon tools", () => {
  const scope: BeaconScope = {
    ...DEFAULT_BEACON_SCOPE,
    exec: true,
    execAllowlist: ["git"],
    readRoots: ["/data"],
  }
  const beacon: BeaconConfig = {
    id: "b1",
    label: "Build box",
    publicKey: "key",
    os: "linux",
    scope,
    enabled: true,
    createdAt: "2026-10-08T00:00:00.000Z",
    updatedAt: "2026-10-08T00:00:00.000Z",
  }
  const evaluateBeacon = (toolName: string, args: JsonObject, config: BeaconConfig = beacon) =>
    policy.evaluate({ toolName, args, chatPolicy: POLICY_DEFAULT, cwd: "/tmp", beacons: [config] }).verdict
  const withScope = (patch: Partial<BeaconScope>): BeaconConfig => ({ ...beacon, scope: { ...scope, ...patch } })

  test("a read inside the read roots asks while auto-run is off and auto-allows when it is on", () => {
    const args = { beaconId: "b1", path: "/data/notes.txt" }
    expect(evaluateBeacon("mcp__kanna__beacon_read", args)).toBe("ask")
    expect(evaluateBeacon("mcp__kanna__beacon_read", args, withScope({ autoRunScripts: true }))).toBe("auto-allow")
  })

  test("a read outside the read roots is denied even with auto-run on", () => {
    const args = { beaconId: "b1", path: "/etc/passwd" }
    expect(evaluateBeacon("mcp__kanna__beacon_read", args, withScope({ autoRunScripts: true }))).toBe("auto-deny")
  })

  test("exec auto-allows an allowlisted verb, asks for an unlisted one and is denied when exec is off", () => {
    expect(evaluateBeacon("mcp__kanna__beacon_exec", { beaconId: "b1", cmd: "git", args: ["status"] })).toBe("auto-allow")
    expect(evaluateBeacon("mcp__kanna__beacon_exec", { beaconId: "b1", cmd: "make" })).toBe("ask")
    expect(evaluateBeacon("mcp__kanna__beacon_exec", { beaconId: "b1", cmd: "git" }, withScope({ exec: false }))).toBe("auto-deny")
  })

  test("a script asks unless auto-run is on", () => {
    const args = { beaconId: "b1", body: "echo hi" }
    expect(evaluateBeacon("mcp__kanna__beacon_script", args)).toBe("ask")
    expect(evaluateBeacon("mcp__kanna__beacon_script", args, withScope({ autoRunScripts: true }))).toBe("auto-allow")
  })

  test("a script whose body hash is trusted auto-allows with auto-run off and an untrusted body asks", () => {
    const trusted = withScope({ trustedScriptHashes: [beaconScriptHash("echo hi")] })
    expect(evaluateBeacon("mcp__kanna__beacon_script", { beaconId: "b1", body: "echo hi" }, trusted)).toBe("auto-allow")
    expect(evaluateBeacon("mcp__kanna__beacon_script", { beaconId: "b1", body: "echo changed" }, trusted)).toBe("ask")
  })

  test("a trusted script hash does not allow a script once exec is off", () => {
    const config = withScope({ exec: false, trustedScriptHashes: [beaconScriptHash("echo hi")] })
    expect(evaluateBeacon("mcp__kanna__beacon_script", { beaconId: "b1", body: "echo hi" }, config)).toBe("auto-deny")
  })

  test("beacon_list is always allowed because it only reads metadata", () => {
    expect(evaluateBeacon("mcp__kanna__beacon_list", {})).toBe("auto-allow")
  })

  test("an unknown or disabled beacon is denied", () => {
    const args = { beaconId: "ghost", path: "/data/a" }
    expect(evaluateBeacon("mcp__kanna__beacon_read", args)).toBe("auto-deny")
    expect(evaluateBeacon("mcp__kanna__beacon_read", { beaconId: "b1", path: "/data/a" }, { ...beacon, enabled: false })).toBe("auto-deny")
  })

  test("an ask verdict forces a prompt even when the chat default is auto-allow", () => {
    const verdict = policy.evaluate({
      toolName: "mcp__kanna__beacon_exec",
      args: { beaconId: "b1", cmd: "make" },
      chatPolicy: { ...POLICY_DEFAULT, defaultAction: "auto-allow" },
      cwd: "/tmp",
      beacons: [beacon],
    })
    expect(verdict.verdict).toBe("ask")
  })
})
