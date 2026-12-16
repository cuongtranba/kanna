import type { Page } from "@playwright/test"

export interface PaneRenderCounts {
  renders: number
  components: string[]
  mutations: number
  mutationSamples: string[]
}

export async function installRenderProbe(page: Page) {
  await page.addInitScript(() => {
    const PERFORMED_WORK = 1
    const HOST_COMPONENT = 5
    const COMPONENT_TAGS = new Set([0, 1, 11, 14, 15])
    const probe = { target: null as Element | null, renders: 0, components: [] as string[], commits: 0 }
    Object.assign(window, { kannaRenderProbe: probe })
    type Fiber = { tag: number; flags: number; type: unknown; child: Fiber | null; sibling: Fiber | null; return: Fiber | null; alternate: Fiber | null; stateNode: unknown }
    const nameOf = (fiber: Fiber) => {
      const type = fiber.type as { displayName?: string; name?: string; render?: { name?: string }; type?: { name?: string } } | null
      return type?.displayName ?? type?.name ?? type?.render?.name ?? type?.type?.name ?? "anonymous"
    }
    const insideTarget = (fiber: Fiber) => {
      for (let node = fiber.return; node; node = node.return) {
        if (node.tag === HOST_COMPONENT && node.stateNode instanceof Element) return probe.target?.contains(node.stateNode) ?? false
      }
      return false
    }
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
          if (!probe.target) return
          const stack: Fiber[] = [root.current]
          while (stack.length > 0) {
            const fiber = stack.pop()
            if (!fiber) continue
            const rendered = COMPONENT_TAGS.has(fiber.tag) && (fiber.alternate === null || (fiber.flags & PERFORMED_WORK) !== 0)
            if (rendered && insideTarget(fiber)) {
              probe.renders += 1
              if (probe.components.length < 40) probe.components.push(nameOf(fiber))
            }
            if (fiber.sibling) stack.push(fiber.sibling)
            if (fiber.child && fiber.child !== fiber.alternate?.child) stack.push(fiber.child)
          }
        },
      },
    })
  })
}

export async function watchPane(page: Page, selector: string) {
  await page.evaluate((paneSelector) => {
    const target = document.querySelector(paneSelector)
    if (!target) throw new Error(`no pane for ${paneSelector}`)
    const probe = Reflect.get(window, "kannaRenderProbe") as { target: Element | null; renders: number; components: string[] }
    probe.target = target
    probe.renders = 0
    probe.components = []
    const writes = { count: 0, samples: [] as string[] }
    Object.assign(window, { kannaPaneWrites: writes })
    new MutationObserver((records) => {
      for (const record of records) {
        writes.count += 1
        if (writes.samples.length < 6) writes.samples.push(`${record.type}:${record.attributeName ?? ""}:${record.target.nodeName}`)
      }
    }).observe(target, { subtree: true, childList: true, characterData: true, attributes: true })
  }, selector)
}

export async function paneCounts(page: Page): Promise<PaneRenderCounts> {
  return await page.evaluate(() => {
    const probe = Reflect.get(window, "kannaRenderProbe") as { renders: number; components: string[] }
    const writes = Reflect.get(window, "kannaPaneWrites") as { count: number; samples: string[] }
    return { renders: probe.renders, components: [...probe.components], mutations: writes.count, mutationSamples: [...writes.samples] }
  })
}

export async function commitCount(page: Page): Promise<number> {
  return await page.evaluate(() => (Reflect.get(window, "kannaRenderProbe") as { commits: number }).commits)
}
