import type { Page } from "@playwright/test"

export interface RegionCounts {
  renders: number
  mutations: number
}

export interface RenderCounts {
  commits: number
  regions: Record<string, RegionCounts>
}

export async function installRenderProbe(page: Page) {
  await page.addInitScript(() => {
    const PERFORMED_WORK = 1
    const HOST_COMPONENT = 5
    const COMPONENT_TAGS = new Set([0, 1, 11, 14, 15])
    type Fiber = { tag: number; flags: number; child: Fiber | null; sibling: Fiber | null; return: Fiber | null; alternate: Fiber | null; stateNode: unknown }
    type Region = { anchors: Element[]; renders: number; mutations: number; observer: MutationObserver }
    const probe = { regions: new Map<string, Region>(), commits: 0 }
    Object.assign(window, { kannaRenderProbe: probe })
    const hostAbove = (fiber: Fiber) => {
      for (let node = fiber.return; node; node = node.return) if (node.tag === HOST_COMPONENT && node.stateNode instanceof Element) return node.stateNode
      return null
    }
    const credit = (fiber: Fiber) => {
      const host = hostAbove(fiber)
      if (host === null) return
      for (const region of probe.regions.values()) if (region.anchors.some((anchor) => anchor.contains(host))) region.renders += 1
    }
    const onCommitFiberRoot = (_id: number, root: { current: Fiber }) => {
      probe.commits += 1
      if (probe.regions.size === 0) return
      const stack: Fiber[] = [root.current]
      while (stack.length > 0) {
        const fiber = stack.pop()
        if (!fiber) continue
        if (COMPONENT_TAGS.has(fiber.tag) && (fiber.alternate === null || (fiber.flags & PERFORMED_WORK) !== 0)) credit(fiber)
        if (fiber.sibling) stack.push(fiber.sibling)
        if (fiber.child && fiber.child !== fiber.alternate?.child) stack.push(fiber.child)
      }
    }
    const ignore = () => undefined
    Object.assign(window, {
      __REACT_DEVTOOLS_GLOBAL_HOOK__: { supportsFiber: true, renderers: new Map(), inject: () => 1, checkDCE: ignore, onScheduleFiberRoot: ignore, onCommitFiberUnmount: ignore, onPostCommitFiberRoot: ignore, onCommitFiberRoot },
    })
  })
}

export async function watchRegions(page: Page, regions: Readonly<Record<string, string>>) {
  await page.evaluate((selectors) => {
    type Region = { anchors: Element[]; renders: number; mutations: number; observer: MutationObserver }
    const probe = Reflect.get(window, "kannaRenderProbe") as { regions: Map<string, Region>; commits: number }
    for (const region of probe.regions.values()) region.observer.disconnect()
    probe.regions.clear()
    probe.commits = 0
    for (const [name, selector] of Object.entries(selectors)) {
      const anchors = [...document.querySelectorAll(selector)]
      if (anchors.length === 0) throw new Error(`no anchor for ${name}: ${selector}`)
      const region: Region = { anchors, renders: 0, mutations: 0, observer: new MutationObserver((records) => { region.mutations += records.length }) }
      for (const anchor of anchors) region.observer.observe(anchor, { subtree: true, childList: true, characterData: true, attributes: true })
      probe.regions.set(name, region)
    }
  }, regions)
}

export async function renderCounts(page: Page): Promise<RenderCounts> {
  return await page.evaluate(() => {
    type Region = { renders: number; mutations: number; observer: MutationObserver }
    const probe = Reflect.get(window, "kannaRenderProbe") as { regions: Map<string, Region>; commits: number }
    const regions: Record<string, { renders: number; mutations: number }> = {}
    for (const [name, region] of probe.regions) regions[name] = { renders: region.renders, mutations: region.mutations + region.observer.takeRecords().length }
    return { commits: probe.commits, regions }
  })
}

export async function frames(page: Page, count: number) {
  await page.evaluate(async (total) => {
    for (let index = 0; index < total; index += 1) await new Promise((resolve) => requestAnimationFrame(resolve))
  }, count)
}
