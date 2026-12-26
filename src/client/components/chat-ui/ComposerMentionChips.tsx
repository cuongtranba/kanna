import { useMemo } from "react"
import { Bot, Radio } from "lucide-react"
import { beaconMentionChips } from "#client/lib/beaconMentionChips.ts"
import { cn } from "#client/lib/utils.ts"
import { selectCustomBeacons, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { createAgentMentionRegex } from "#shared/mention-pattern.ts"
import type { Subagent } from "#shared/types.ts"

interface MentionChip {
  kind: "ok" | "missing"
  family: "agent" | "beacon"
  label: string
}

const EMPTY_SUBAGENTS: Subagent[] = []

function agentMentionChips(text: string, subagents: readonly Subagent[]): MentionChip[] {
  const byNameLower = new Map(subagents.map((subagent) => [subagent.name.toLowerCase(), subagent]))
  return [...text.matchAll(createAgentMentionRegex())].flatMap((match): MentionChip[] => {
    const name = match[2]
    if (!name) return []
    const hit = byNameLower.get(name.toLowerCase())
    return [hit ? { kind: "ok", family: "agent", label: hit.name } : { kind: "missing", family: "agent", label: name }]
  })
}

export function ComposerMentionChips({ text }: { text: string }) {
  const subagents = useAppSettingsStore((state) => state.settings?.subagents ?? EMPTY_SUBAGENTS)
  const beacons = useAppSettingsStore(selectCustomBeacons)
  const chips = useMemo<MentionChip[]>(
    () => [
      ...agentMentionChips(text, subagents),
      ...beaconMentionChips(text, beacons).map(({ kind, label }): MentionChip => ({ kind, label, family: "beacon" })),
    ],
    [text, subagents, beacons],
  )
  if (chips.length === 0) return null
  return (
    <div className="mb-[5px] flex flex-wrap gap-1">
      {chips.map((chip, i) => (
        <span
          key={`${chip.family}:${chip.kind}:${chip.label}:${i}`}
          className={cn(
            "inline-flex items-center gap-1 rounded-[9px] px-2 py-1 text-xs",
            chip.kind === "ok" ? "bg-brand-tint text-brand" : "bg-destructive/15 text-destructive",
          )}
        >
          {chip.family === "beacon" ? <Radio aria-hidden className="h-3 w-3" /> : <Bot aria-hidden className="h-3 w-3" />}
          {chip.family}/{chip.label}
          {chip.kind === "missing" && <span className="ml-1 font-medium">unknown</span>}
        </span>
      ))}
    </div>
  )
}
