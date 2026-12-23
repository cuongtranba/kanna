import type { SidebarProjectGroup } from "#shared/types.ts"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import { projectOwnerLabels } from "#client/lib/sessionIndex.ts"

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

export interface CheckoutIdentity {
  readonly ownerKey: string
  readonly repoLabel: string
  readonly worktreeName: string | null
  readonly path: string
}

export function checkoutPlace(checkout: CheckoutIdentity): string {
  return checkout.worktreeName === null ? "main checkout" : `worktree ${checkout.worktreeName}`
}

export function describeCheckout(projectId: string, checkoutPath: string, groups: readonly SidebarProjectGroup[]): CheckoutIdentity {
  const projectPath = groups.find((group) => group.groupKey === projectId)?.localPath ?? checkoutPath
  return {
    ownerKey: checkoutOwnerKey(projectId, checkoutPath),
    repoLabel: projectOwnerLabels(groups).get(projectId) ?? fileNameOfPath(projectPath),
    worktreeName: checkoutPath === projectPath ? null : fileNameOfPath(checkoutPath),
    path: checkoutPath,
  }
}
