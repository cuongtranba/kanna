const ROLES = new Set(["research", "implement"])
const cfg = JSON.parse(await Bun.file("/secrets/apps.json").text())
const cache = new Map()
const b64url = (b) => Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")
async function appJwt(role) {
  const pem = await Bun.file("/secrets/" + role + ".pem").text()
  const der = Buffer.from(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""), "base64")
  const pkcs8 = pem.includes("BEGIN RSA PRIVATE KEY") ? wrapPkcs1(der) : der
  const key = await crypto.subtle.importKey("pkcs8", pkcs8, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"])
  const now = Math.floor(Date.now() / 1000)
  const data = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." + b64url(JSON.stringify({ iat: now - 60, exp: now + 540, iss: String(cfg[role].id) }))
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(data))
  return data + "." + b64url(new Uint8Array(sig))
}
function wrapPkcs1(der) {
  const len = (n) => n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255]
  const octet = [0x04, ...len(der.length), ...der]
  const alg = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00]
  const body = [0x02, 0x01, 0x00, ...alg, ...octet]
  return new Uint8Array([0x30, ...len(body.length), ...body])
}
async function token(role) {
  const hit = cache.get(role)
  if (hit && hit.expires - Date.now() > 10 * 60 * 1000) return hit.token
  const res = await fetch("https://api.github.com/app/installations/" + cfg[role].installation_id + "/access_tokens", {
    method: "POST",
    headers: { authorization: "Bearer " + (await appJwt(role)), accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "ksep-tokens" },
    body: JSON.stringify({ repositories: ["kanna"] }),
  })
  const j = await res.json()
  if (!res.ok || !j.token) throw new Error("GitHub refused: HTTP " + res.status + " " + (j.message ?? ""))
  cache.set(role, { token: j.token, expires: Date.parse(j.expires_at) })
  return j.token
}
Bun.serve({ hostname: "0.0.0.0", port: 8080, async fetch(req) {
  const role = new URL(req.url).pathname.replace(/^\/token\//, "")
  if (!ROLES.has(role)) return new Response("unknown role\n", { status: 404 })
  try { return new Response(await token(role)) } catch (e) { console.log(String(e)); return new Response("token unavailable\n", { status: 502 }) }
} })
console.log("ksep-tokens on :8080")
