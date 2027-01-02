import type { Page } from "@playwright/test"

export interface RegionCounts {
  renders: number
  mutations: number
  anchors: number
  anchorsStable: boolean
  components: Record<string, number>
}

export async function installRegionProbe(page: Page) {
  await page.addInitScript(() => {
    const PERFORMED_WORK = 1
    const HOST_COMPONENT = 5
    const COMPONENT_TAGS = new Set([0, 1, 11, 14, 15])
    type Fiber = { tag: number; flags: number; type: unknown; child: Fiber | null; sibling: Fiber | null; return: Fiber | null; alternate: Fiber | null; stateNode: unknown }
    type Region = { anchors: Element[]; keys: (string | null)[]; renders: number; mutations: number; components: Record<string, number>; observer: MutationObserver }
    const probe = { regions: new Map<string, Region>(), commits: 0 }
    Object.assign(window, { kannaRegionProbe: probe })
    const nameOf = (fiber: Fiber) => {
      const type = fiber.type as { displayName?: string; name?: string; render?: { name?: string }; type?: { name?: string } } | null
      return type?.displayName ?? type?.name ?? type?.render?.name ?? type?.type?.name ?? "anonymous"
    }
    const hostAbove = (fiber: Fiber) => {
      for (let node = fiber.return; node; node = node.return) if (node.tag === HOST_COMPONENT && node.stateNode instanceof Element) return node.stateNode
      return null
    }
    const hostBelow = (fiber: Fiber) => {
      for (let node = fiber.child; node; node = node.child) if (node.tag === HOST_COMPONENT && node.stateNode instanceof Element) return node.stateNode
      return null
    }
    const holds = (region: Region, element: Element | null) => element !== null && region.anchors.some((anchor) => anchor.contains(element))
    Object.assign(window, {
      __REACT_DEVTOOLS_GLOBAL_HOOK__: {
        supportsFiber: true,
        renderers: new Map(),
        inject: () => 1,
        checkDCE: () => undefined,
        onScheduleFiberRoot: () => undefined,
        onCommitFiberUnmount: () => undefined,
        onPostCommitFiberRoot: () => undefined,
        onCommitFiberRoot: (_id: number, root: { current: Fiber }) => {
          probe.commits += 1
          if (probe.regions.size === 0) return
          const stack: Fiber[] = [root.current]
          while (stack.length > 0) {
            const fiber = stack.pop()
            if (!fiber) continue
            const rendered = COMPONENT_TAGS.has(fiber.tag) && (fiber.alternate === null || (fiber.flags & PERFORMED_WORK) !== 0)
            if (rendered) {
              const above = hostAbove(fiber)
              const below = hostBelow(fiber)
              for (const region of probe.regions.values()) {
                if (!holds(region, above) && !holds(region, below)) continue
                region.renders += 1
                const name = nameOf(fiber)
                region.components[name] = (region.components[name] ?? 0) + 1
              }
            }
            if (fiber.sibling) stack.push(fiber.sibling)
            if (fiber.child && fiber.child !== fiber.alternate?.child) stack.push(fiber.child)
          }
        },
      },
    })
  })
}

export async function watchRegions(page: Page, regions: Readonly<Record<string, string>>, keyAttribute = "data-transcript-row-id") {
  await page.evaluate(({ regions, keyAttribute }) => {
    type Region = { anchors: Element[]; keys: (string | null)[]; renders: number; mutations: number; components: Record<string, number>; observer: MutationObserver }
    const probe = Reflect.get(window, "kannaRegionProbe") as { regions: Map<string, Region>; commits: number }
    for (const region of probe.regions.values()) region.observer.disconnect()
    probe.regions.clear()
    probe.commits = 0
    for (const [name, selector] of Object.entries(regions)) {
      const anchors = [...document.querySelectorAll(selector)]
      if (anchors.length === 0) throw new Error(`no anchor for ${name}: ${selector}`)
      const region: Region = { anchors, keys: anchors.map((anchor) => anchor.getAttribute(keyAttribute)), renders: 0, mutations: 0, components: {}, observer: new MutationObserver((records) => { region.mutations += records.length }) }
      for (const anchor of anchors) region.observer.observe(anchor, { subtree: true, childList: true, characterData: true, attributes: true })
      probe.regions.set(name, region)
    }
  }, { regions, keyAttribute })
}

export async function regionCounts(page: Page, keyAttribute = "data-transcript-row-id"): Promise<{ commits: number; regions: Record<string, RegionCounts> }> {
  return await page.evaluate((keyAttribute) => {
    type Region = { anchors: Element[]; keys: (string | null)[]; renders: number; mutations: number; components: Record<string, number>; observer: MutationObserver }
    const probe = Reflect.get(window, "kannaRegionProbe") as { regions: Map<string, Region>; commits: number }
    const regions: Record<string, { renders: number; mutations: number; anchors: number; anchorsStable: boolean; components: Record<string, number> }> = {}
    for (const [name, region] of probe.regions) {
      for (const record of region.observer.takeRecords()) if (record) region.mutations += 1
      const anchorsStable = region.anchors.every((anchor, index) => anchor.isConnected && anchor.getAttribute(keyAttribute) === region.keys[index])
      regions[name] = { renders: region.renders, mutations: region.mutations, anchors: region.anchors.length, anchorsStable, components: { ...region.components } }
    }
    return { commits: probe.commits, regions }
  }, keyAttribute)
}

export async function frames(page: Page, count: number) {
  await page.evaluate(async (count) => {
    for (let index = 0; index < count; index += 1) await new Promise((resolve) => requestAnimationFrame(resolve))
  }, count)
}
