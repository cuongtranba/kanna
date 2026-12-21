import { test } from "@playwright/test"
import { mkdir, writeFile } from "node:fs/promises"

const OUT = process.env.R14ZL_OUT ?? "/tmp/r14zl/causality"
const HEIGHTS = [101.390625, 50.390625, 73.4, 120.65, 88.125, 61.7, 95.3, 140.55]

function page(rows: number): string {
  const items = Array.from({ length: rows }, (_, i) => `<div class="row" id="r${i}" style="height:${HEIGHTS[i % HEIGHTS.length]}px">row ${i}</div>`).join("")
  return `<!doctype html><html><body style="margin:0"><div id="s" style="height:600px;overflow:auto;position:relative"><div id="c">${items}</div></div></body></html>`
}

for (const dpr of [1, 2, 3]) {
  test(`causality at dpr ${dpr}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 800, height: 700 }, deviceScaleFactor: dpr })
    const p = await context.newPage()
    await p.setContent(page(400))
    const e1 = await p.evaluate(() => {
      const s = document.getElementById("s")!
      const out: Array<{ set: number, read: number }> = []
      for (const v of [1000, 1000.125, 1000.25, 1000.375, 1000.5, 1000.625, 1000.75, 1000.875, 1000.4]) { s.scrollTop = v; out.push({ set: v, read: s.scrollTop }) }
      s.scrollTop = 1000
      s.scrollBy({ top: 0.25, behavior: "instant" as ScrollBehavior })
      out.push({ set: -1, read: s.scrollTop })
      return out
    })
    const prepend = async (mode: "native" | "js" | "js-compensated", added: number[]) => {
      await p.setContent(page(400))
      return await p.evaluate(async ({ mode, added }) => {
        const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)))
        const s = document.getElementById("s")!
        const c = document.getElementById("c")!
        s.style.overflowAnchor = mode === "native" ? "auto" : "none"
        s.scrollTop = 8000
        await frame(); await frame()
        const anchor = [...c.children].find((el) => el.getBoundingClientRect().top >= s.getBoundingClientRect().top + 50) as HTMLElement
        const before = anchor.getBoundingClientRect().top
        const scrollBefore = s.scrollTop
        const frag = document.createDocumentFragment()
        for (const h of added) { const d = document.createElement("div"); d.className = "row"; d.style.height = h + "px"; frag.appendChild(d) }
        c.prepend(frag)
        const sum = added.reduce((a, b) => a + b, 0)
        if (mode !== "native") s.scrollTop = scrollBefore + sum
        let residual = 0
        if (mode === "js-compensated") { residual = (scrollBefore + sum) - s.scrollTop; c.style.transform = `translateY(${-residual}px)` }
        await frame(); await frame()
        const after = anchor.getBoundingClientRect().top
        return { mode, addedSum: sum, scrollBefore, scrollAfter: s.scrollTop, scrollDelta: s.scrollTop - scrollBefore, residualApplied: residual, anchorBefore: before, anchorAfter: after, drift: after - before }
      }, { mode, added })
    }
    const fractional = [101.390625, 50.390625, 73.4]
    const integral = [101, 50, 73]
    const e2 = [] as unknown[]
    for (const mode of ["native", "js", "js-compensated"] as const) for (const added of [fractional, integral, [0.25], [0.5], [0.75]]) e2.push(await prepend(mode, added))
    const repeated = [] as unknown[]
    for (const mode of ["native", "js", "js-compensated"] as const) {
      await p.setContent(page(400))
      repeated.push(await p.evaluate(async ({ mode }) => {
        const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)))
        const s = document.getElementById("s")!
        const c = document.getElementById("c")!
        s.style.overflowAnchor = mode === "native" ? "auto" : "none"
        s.scrollTop = 8000
        await frame(); await frame()
        const anchor = [...c.children].find((el) => el.getBoundingClientRect().top >= s.getBoundingClientRect().top + 50) as HTMLElement
        const before = anchor.getBoundingClientRect().top
        let intended = s.scrollTop
        const drifts: number[] = []
        for (let k = 0; k < 10; k++) {
          const frag = document.createDocumentFragment()
          let sum = 0
          const made: HTMLElement[] = []
          for (const h of [101.390625, 50.390625, 73.4]) { const d = document.createElement("div"); d.style.height = h + "px"; made.push(d); frag.appendChild(d) }
          c.prepend(frag)
          for (const d of made) sum += d.getBoundingClientRect().height
          intended += sum
          if (mode !== "native") s.scrollTop = intended
          if (mode === "js-compensated") c.style.transform = `translateY(${s.scrollTop - intended}px)`
          await frame()
          drifts.push(anchor.getBoundingClientRect().top - before)
        }
        return { mode, drifts }
      }, { mode }))
    }
    await mkdir(OUT, { recursive: true })
    await writeFile(`${OUT}/causality-dpr${dpr}.json`, JSON.stringify({ dpr, userAgent: await p.evaluate(() => navigator.userAgent), scrollTopQuantization: e1, prepend: e2, repeated }, null, 1))
    await context.close()
  })
}
