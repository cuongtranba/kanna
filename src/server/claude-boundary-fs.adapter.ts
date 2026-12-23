import { lstatSync, realpathSync } from "node:fs"
import type { BoundaryFs } from "#server/claude-boundary.ts"

export const boundaryFsAdapter: BoundaryFs = {
  realpath: (p) => realpathSync(p),
  exists: (p) => {
    try {
      lstatSync(p)
      return true
    } catch {
      return false
    }
  },
}
