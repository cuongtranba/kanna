import { runDetached } from "../lib/runDetached"
import { inertTabPresence, type TabPresencePort } from "../ports/tabPresencePort"

const LOCK_PREFIX = "kanna.chat-input.tab:"
const CHANNEL_NAME = "kanna.chat-input.tabs"
const ASK = "who"
const ANSWER_PREFIX = "here:"
const ANSWER_WINDOW_MS = 300

function lockPresence(locks: LockManager): TabPresencePort {
  return {
    join: (tab) => {
      runDetached("chat input tab presence", locks.request(LOCK_PREFIX + tab, () => new Promise<void>(() => {})))
    },
    live: async () => {
      const snapshot = await locks.query()
      const names = [...(snapshot.held ?? []), ...(snapshot.pending ?? [])].map((lock) => lock.name ?? "")
      return new Set(names.filter((name) => name.startsWith(LOCK_PREFIX)).map((name) => name.slice(LOCK_PREFIX.length)))
    },
  }
}

function channelPresence(): TabPresencePort {
  const joined = new Set<string>()
  let listener: BroadcastChannel | null = null
  return {
    join: (tab) => {
      joined.add(tab)
      if (listener !== null) return
      const channel = new BroadcastChannel(CHANNEL_NAME)
      channel.addEventListener("message", (event: MessageEvent<string>) => {
        if (event.data === ASK) for (const own of joined) channel.postMessage(ANSWER_PREFIX + own)
      })
      listener = channel
    },
    live: () =>
      new Promise((resolve) => {
        const seen = new Set(joined)
        const asker = new BroadcastChannel(CHANNEL_NAME)
        asker.addEventListener("message", (event: MessageEvent<string>) => {
          if (typeof event.data === "string" && event.data.startsWith(ANSWER_PREFIX)) seen.add(event.data.slice(ANSWER_PREFIX.length))
        })
        asker.postMessage(ASK)
        setTimeout(() => {
          asker.close()
          resolve(seen)
        }, ANSWER_WINDOW_MS)
      }),
  }
}

function browserPresence(): TabPresencePort {
  const locks: LockManager | null | undefined = typeof navigator === "undefined" ? undefined : navigator.locks
  if (locks) return lockPresence(locks)
  const insecure = typeof isSecureContext !== "undefined" && !isSecureContext
  if (insecure && typeof BroadcastChannel !== "undefined") return channelPresence()
  return inertTabPresence
}

export const browserTabPresence: TabPresencePort = browserPresence()
