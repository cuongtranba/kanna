const SEPARATOR = "@"

export function checkoutOwnerKey(projectId: string, checkoutPath: string | null): string {
  return checkoutPath === null ? projectId : `${projectId}${SEPARATOR}${checkoutPath}`
}

export function ownedPathKey(ownerKey: string, path: string): string {
  return `${ownerKey}\n${path}`
}

export function isOwnedByProject(ownerKey: string, projectId: string): boolean {
  return ownerKey === projectId || ownerKey.startsWith(`${projectId}${SEPARATOR}`)
}

export function omitProjectOwned<V>(record: Readonly<Record<string, V>>, projectId: string): Record<string, V> {
  return Object.fromEntries(Object.entries(record).filter(([ownerKey]) => !isOwnedByProject(ownerKey, projectId)))
}
