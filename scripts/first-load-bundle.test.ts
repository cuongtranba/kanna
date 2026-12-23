import { describe, expect, test } from "vite-plus/test"
import { gzipSync } from "node:zlib"
import { measureFirstLoad } from "#scripts/first-load-bundle.ts"

const encoder = new TextEncoder()

function assets(contents: Record<string, string>): (path: string) => Uint8Array {
  return (path) => {
    const text = contents[path]
    if (text === undefined) throw new Error(`unexpected read of ${path}`)
    return encoder.encode(text)
  }
}

function gzipLength(text: string): number {
  return gzipSync(encoder.encode(text)).byteLength
}

describe("measureFirstLoad", () => {
  test("sums the entry script and every modulepreload file in gzip bytes", () => {
    const html = [
      "<!doctype html><html><head>",
      '<script type="module" crossorigin src="/assets/index-a1.js"></script>',
      '<link rel="modulepreload" crossorigin href="/assets/react-b2.js">',
      '<link crossorigin rel="modulepreload" href="/assets/theme-c3.js">',
      '<link rel="stylesheet" crossorigin href="/assets/index-d4.css">',
      "</head></html>",
    ].join("\n")
    const contents = {
      "assets/index-a1.js": "entry ".repeat(400),
      "assets/react-b2.js": "react ".repeat(300),
      "assets/theme-c3.js": "theme ".repeat(200),
    }

    const load = measureFirstLoad(html, assets(contents))

    expect(load.files.map((entry) => entry.path)).toEqual([
      "assets/index-a1.js",
      "assets/react-b2.js",
      "assets/theme-c3.js",
    ])
    expect(load.gzipBytes).toBe(
      gzipLength(contents["assets/index-a1.js"]) +
        gzipLength(contents["assets/react-b2.js"]) +
        gzipLength(contents["assets/theme-c3.js"]),
    )
  })

  test("counts a file once when the entry is also preloaded", () => {
    const html = [
      '<script type="module" src="/assets/index-a1.js"></script>',
      '<link rel="modulepreload" href="/assets/index-a1.js">',
    ].join("")
    const contents = { "assets/index-a1.js": "entry ".repeat(50) }

    const load = measureFirstLoad(html, assets(contents))

    expect(load.files).toHaveLength(1)
    expect(load.gzipBytes).toBe(gzipLength(contents["assets/index-a1.js"]))
  })

  test("measures the entry alone when nothing is preloaded", () => {
    const html = '<script type="module" crossorigin src="/assets/index-a1.js"></script>'
    const contents = { "assets/index-a1.js": "entry" }

    expect(measureFirstLoad(html, assets(contents)).files).toEqual([
      { path: "assets/index-a1.js", gzipBytes: gzipLength("entry") },
    ])
  })

  test("refuses an index.html without an entry script", () => {
    expect(() => measureFirstLoad("<html></html>", assets({}))).toThrow(
      "Client entry script was not found in dist/client/index.html",
    )
  })
})
