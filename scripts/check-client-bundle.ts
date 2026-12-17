import { readFileSync } from "node:fs"
import { join } from "node:path"
import { measureFirstLoad } from "#scripts/first-load-bundle.ts"

const clientDir = join(import.meta.dirname, "..", "dist", "client")
const html = readFileSync(join(clientDir, "index.html"), "utf8")
const firstLoad = measureFirstLoad(html, (path) => readFileSync(join(clientDir, path)))
const maximumGzipBytes = 700_000
const summary = `${firstLoad.gzipBytes} gzip bytes in ${firstLoad.files.length} files`

if (firstLoad.gzipBytes > maximumGzipBytes) {
  throw new Error(`Client first load is ${summary}; budget is ${maximumGzipBytes}`)
}

console.log(`Client first load (entry + modulepreloads): ${summary} (budget ${maximumGzipBytes})`)
