
const PORT = 47811
const STATE = crypto.randomUUID()
const roles = {
  research: { name: "kanna-ksep-research", description: "KSEP research identity for cuongtranba/kanna: reads code and files issue drafts. No code write, no workflow, admin or merge rights.", default_permissions: { issues: "write", contents: "read", metadata: "read", pull_requests: "read", actions: "read", checks: "read" } },
  implement: { name: "kanna-ksep-implement", description: "KSEP implementation identity for cuongtranba/kanna: pushes ksep/* branches and opens pull requests. No workflow, admin or ruleset bypass rights.", default_permissions: { contents: "write", pull_requests: "write", issues: "write", metadata: "read", actions: "read", checks: "read", statuses: "read" } },
}
const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")
const page = (body) => new Response("<!doctype html><meta charset=utf-8><title>KSEP setup</title><body style='font-family:sans-serif'>" + body, { headers: { "content-type": "text/html; charset=utf-8" } })
async function storeKey(role, pem) {
  const b64 = Buffer.from(pem).toString("base64")
  const p = Bun.spawn(["security", "-i"], { stdin: "pipe", stdout: "ignore", stderr: "pipe" })
  p.stdin.write("add-generic-password -U -s ksep-github-app-" + role + " -a private-key -w " + b64 + "\n")
  p.stdin.end()
  const code = await p.exited
  if (code !== 0) throw new Error("security exited " + code + ": " + (await new Response(p.stderr).text()))
}
Bun.serve({ hostname: "127.0.0.1", port: PORT, async fetch(req) {
  const u = new URL(req.url)
  const role = u.searchParams.get("role") ?? ""
  const r = roles[role]
  if (!r) return page("unknown role")
  if (u.pathname === "/start") {
    const manifest = { name: r.name, url: "https://github.com/cuongtranba/kanna", description: r.description, hook_attributes: { url: "https://github.com/cuongtranba/kanna", active: false }, redirect_url: "http://127.0.0.1:" + PORT + "/callback?role=" + role, public: false, default_permissions: r.default_permissions, default_events: [] }
    return page("<form id=f method=post action='https://github.com/settings/apps/new?state=" + STATE + "'><input type=hidden name=manifest value=\"" + esc(JSON.stringify(manifest)) + "\"><button>Continue to GitHub</button></form><script>document.getElementById('f').submit()</script>")
  }
  if (u.pathname === "/callback") {
    if (u.searchParams.get("state") !== STATE) return page("state mismatch: refused")
    const code = u.searchParams.get("code") ?? ""
    if (!/^[A-Za-z0-9_-]+$/.test(code)) return page("bad code")
    const res = await fetch("https://api.github.com/app-manifests/" + code + "/conversions", { method: "POST", headers: { accept: "application/vnd.github+json", "user-agent": "ksep-setup", "x-github-api-version": "2022-11-28" } })
    const j = await res.json()
    if (!res.ok || !j.pem) { console.log("conversion failed for " + role + ": HTTP " + res.status + " " + (j.message ?? "")); return page("conversion failed: HTTP " + res.status) }
    await storeKey(role, j.pem)
    const cfg = { role, id: j.id, slug: j.slug, client_id: j.client_id, html_url: j.html_url, owner: j.owner?.login, permissions: j.permissions, created_at: new Date().toISOString() }
    await Bun.write(process.env.HOME + "/.ksep/apps/" + role + ".json", JSON.stringify(cfg, null, 2) + "\n")
    console.log("created " + role + " app id=" + j.id + " slug=" + j.slug + " owner=" + cfg.owner + " permissions=" + JSON.stringify(j.permissions))
    return page("KSEP " + role + " app created: <b>" + esc(j.slug) + "</b>. The private key is in the macOS Keychain. You can close this tab.")
  }
  return page("not found")
} })
console.log("ksep setup server on 127.0.0.1:" + PORT)
