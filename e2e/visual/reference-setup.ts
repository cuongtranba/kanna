import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { createServer } from "node:http"
import type { TestProject } from "vite-plus/test/node"
import { REFERENCE_PORT, REFERENCE_SHA256 } from "#e2e/visual/matrix.ts"

export default async function setup(project: TestProject) {
  const path = process.env.KANNA_REFERENCE_HTML
  if (!path) throw new Error("set KANNA_REFERENCE_HTML to the reference prototype HTML (SHA-256 " + REFERENCE_SHA256 + ")")
  const html = await readFile(path)
  const digest = createHash("sha256").update(html).digest("hex")
  if (digest !== REFERENCE_SHA256) throw new Error("KANNA_REFERENCE_HTML has SHA-256 " + digest + ", expected " + REFERENCE_SHA256)
  const server = createServer((request, response) => {
    if (request.url !== "/" && !request.url?.startsWith("/#")) {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html)
  })
  await new Promise<void>((resolve) => server.listen(REFERENCE_PORT, "127.0.0.1", resolve))
  project.provide("kannaReferenceUrl", "http://127.0.0.1:" + String(REFERENCE_PORT) + "/")
  return async () => { await new Promise<void>((resolve) => server.close(() => resolve())) }
}
