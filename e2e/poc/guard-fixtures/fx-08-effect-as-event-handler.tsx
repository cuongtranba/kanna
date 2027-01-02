import { useEffect } from "react"
import { useChatStore } from "#client/render-gate-poc/store.ts"
export function A({ submitted, onDone }: { submitted: boolean; onDone: () => void }) { useEffect(() => { if (submitted) { useChatStore.getState().setName("sent"); onDone() } }, [submitted, onDone]); return null }
