import { runDetached } from "#client/lib/runDetached.ts"
import { inertTabPresence, type TabPresencePort } from "#client/ports/tabPresencePort.ts"

const LOCK_PREFIX = "kanna.chat-input.tab:"

export interface TabLocks {
  request(name: string, callback: () => Promise<void>): Promise<void>
  query(): Promise<{ held?: { name?: string }[]; pending?: { name?: string }[] }>
}

export interface PageLifecycle {
  addEventListener(type: "pagehide", listener: (event: { readonly persisted: boolean }) => void): void
}

export interface TabPresenceCapabilities {
  locks: TabLocks | null | undefined
  page: PageLifecycle | undefined
}

function leaveWhenUnloaded(page: PageLifecycle | undefined, leave: () => void) {
  page?.addEventListener("pagehide", (event) => {
    if (!event.persisted) leave()
  })
}

function lockPresence(locks: TabLocks, page: PageLifecycle | undefined): TabPresencePort {
  return {
    join: (tab, leave) => {
      runDetached("chat input tab presence", locks.request(LOCK_PREFIX + tab, () => new Promise<void>(() => {})))
      leaveWhenUnloaded(page, leave)
    },
    live: async () => {
      const snapshot = await locks.query()
      const names = [...(snapshot.held ?? []), ...(snapshot.pending ?? [])].map((lock) => lock.name ?? "")
      return new Set(names.filter((name) => name.startsWith(LOCK_PREFIX)).map((name) => name.slice(LOCK_PREFIX.length)))
    },
  }
}

function unloadPresence(page: PageLifecycle): TabPresencePort {
  return {
    join: (_tab, leave) => leaveWhenUnloaded(page, leave),
    live: () => Promise.resolve(null),
  }
}

export function tabPresenceFor({ locks, page }: TabPresenceCapabilities): TabPresencePort {
  if (locks) return lockPresence(locks, page)
  if (page) return unloadPresence(page)
  return inertTabPresence
}

export const browserTabPresence: TabPresencePort = tabPresenceFor({
  locks: typeof navigator === "undefined" ? undefined : navigator.locks,
  page: typeof window === "undefined" ? undefined : window,
})
