import { createBeaconPairingStore, type BeaconPairingStore } from "#server/beacon-pairing.ts"

let instance: BeaconPairingStore | null = null

export function getBeaconPairingStore(): BeaconPairingStore {
  instance ??= createBeaconPairingStore()
  return instance
}

export function setBeaconPairingStoreForTest(store: BeaconPairingStore | null): void {
  instance = store
}
