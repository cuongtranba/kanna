import { useMemo } from "react"
import { Cloud, Monitor } from "lucide-react"
import type { AgentProvider } from "#shared/core-types.ts"
import { PROVIDER_RUN_TRAITS } from "#shared/run-environments/provider-traits.ts"
import { runEnvironmentFor, type RunEnvironmentPublic } from "#shared/run-environments/settings.ts"
import { InputPopover, PopoverMenuItem } from "#client/components/chat-ui/ChatPreferenceControls.tsx"
import type { CommandPort } from "#client/ports/commandPort.ts"
import { sendCommandWithFeedback } from "#client/lib/commandFeedback.ts"
import { selectRunEnvironments, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"

export interface EnvironmentChoice {
  readonly environmentId: string | null
  readonly pending: boolean
  readonly choose: (environmentId: string) => void
}

export function useChatEnvironmentChoice(commands: CommandPort | null, chatId: string | null, environmentId: string | null): EnvironmentChoice | null {
  const key = pendingActionKey("chat.setEnvironment", chatId ?? "")
  const pending = usePendingAction(key)
  return useMemo(() => {
    if (chatId === null) return null
    return {
      environmentId,
      pending,
      choose: (next) => runPendingAction(key, () => sendCommandWithFeedback(commands, { type: "chat.setEnvironment", chatId, environmentId: next })),
    }
  }, [chatId, commands, environmentId, key, pending])
}

export const ENVIRONMENT_ICONS: Readonly<Record<RunEnvironmentPublic["kind"], typeof Cloud>> = { local: Monitor, cloud: Cloud }

export interface RunEnvironmentOffer {
  readonly environments: readonly RunEnvironmentPublic[]
  readonly current: RunEnvironmentPublic
}

export function useRunEnvironmentOffer(environmentId: string | null | undefined): RunEnvironmentOffer | null {
  const all = useAppSettingsStore(selectRunEnvironments)
  return useMemo(() => {
    const environments = all.filter((environment) => environment.enabled)
    const current = runEnvironmentFor(environments, environmentId)
    return current && environments.length > 1 ? { environments, current } : null
  }, [all, environmentId])
}

function environmentChoiceDescription({ kind, isDefault }: Pick<RunEnvironmentPublic, "kind" | "isDefault">): string {
  const place = kind === "cloud" ? "On Anthropic's servers. Claude Code only" : "Local process"
  return isDefault ? `${place}. Default` : place
}

export function EnvironmentPicker({ choice, provider }: { readonly choice: EnvironmentChoice; readonly provider: AgentProvider }) {
  const offer = useRunEnvironmentOffer(choice.environmentId)
  if (!offer) return null
  const { environments, current } = offer
  const CurrentIcon = ENVIRONMENT_ICONS[current.kind]
  return (
    <InputPopover
      disabled={choice.pending}
      trigger={(
        <>
          <CurrentIcon strokeWidth={1.7} className="size-[18px]" />
          <span className="@max-[46rem]/composer:sr-only">{current.name}</span>
        </>
      )}
    >
      {(close) => environments.map((environment) => {
        const Icon = ENVIRONMENT_ICONS[environment.kind]
        const supported = environment.kind === "local" || PROVIDER_RUN_TRAITS[provider].runsInCloud
        return (
          <PopoverMenuItem
            key={environment.id}
            onClick={() => {
              if (environment.id !== current.id) choice.choose(environment.id)
              close()
            }}
            selected={environment.id === current.id}
            disabled={!supported}
            icon={<Icon className="size-4 shrink-0 text-muted-foreground" />}
            label={environment.name}
            description={environmentChoiceDescription(environment)}
          />
        )
      })}
    </InputPopover>
  )
}
