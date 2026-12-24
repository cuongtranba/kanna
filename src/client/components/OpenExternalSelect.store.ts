import { createFieldStore } from "#client/lib/createFieldStore.ts"
import type { OpenAppTarget } from "#client/components/open-external-menu.tsx"

export const OpenExternalSelectStore = createFieldStore<OpenAppTarget, { lastTarget: OpenAppTarget }>(
  "OpenExternalSelect",
  (lastTarget) => ({ lastTarget }),
)
