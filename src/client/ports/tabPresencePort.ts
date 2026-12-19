export interface TabPresencePort {
  join(tab: string, leave: () => void): void
  live(): Promise<ReadonlySet<string> | null>
}

export const inertTabPresence: TabPresencePort = {
  join: () => {},
  live: () => Promise.resolve(null),
}
