import { useRef } from "react"
import { Button } from "#client/components/ui/button.tsx"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "#client/components/ui/dialog.tsx"
import { TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import { ChatPreferenceControls, ProviderModelLabel, modelLabelOf, type ModelLock, type ModelOptionChange } from "#client/components/chat-ui/ChatPreferenceControls.tsx"
import { EnvironmentPicker, type EnvironmentChoice } from "#client/components/chat-ui/EnvironmentPicker.tsx"
import { cn } from "#client/lib/utils.ts"
import { selectCustomModels, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { ChatTabScopedStore } from "#client/stores/chatTabScopedStore.ts"
import { useChatPreferencesStore, withComposerReasoningEffort, type ComposerState } from "#client/stores/chatPreferencesStore.ts"
import { normalizeClaudeContextWindow, type CustomModelEntry, type ProviderCatalogEntry } from "#shared/types.ts"

export interface ComposerPreferences {
  state: ComposerState
  availableProviders: readonly ProviderCatalogEntry[]
  chooseModel: (model: string) => void
  modelLock?: ModelLock | null
  environment?: EnvironmentChoice | null
}

function withModelOption(state: ComposerState, change: ModelOptionChange, customModels: readonly CustomModelEntry[]): ComposerState {
  if (change.type === "contextWindow") {
    if (state.provider !== "claude") return state
    return { ...state, modelOptions: { ...state.modelOptions, contextWindow: normalizeClaudeContextWindow(state.model, change.contextWindow, customModels) } }
  }
  if (change.type === "fastMode") {
    return state.provider === "codex" ? { ...state, modelOptions: { ...state.modelOptions, fastMode: change.fastMode } } : state
  }
  return withComposerReasoningEffort(state, change.effort)
}

export function composerProvider({ state, availableProviders }: Pick<ComposerPreferences, "state" | "availableProviders">): ProviderCatalogEntry | undefined {
  return availableProviders.find((provider) => provider.id === state.provider) ?? availableProviders[0]
}

interface ComposerPreferencesProps {
  composerId: string
  preferences: ComposerPreferences
  foldsEarly: boolean
}

export function ComposerPreferencesRow({ composerId, preferences, foldsEarly }: ComposerPreferencesProps) {
  const { state, availableProviders, chooseModel, modelLock = null, environment = null } = preferences
  const open = ChatTabScopedStore.useScopedStore((store) => store.chatSettingsOpen)
  const setOpen = ChatTabScopedStore.useScopedStore((store) => store.setChatSettingsOpen)
  const customModels = useAppSettingsStore(selectCustomModels)
  const { resetChatComposerFromProvider, setChatComposerPlanMode, setComposerState } = useChatPreferencesStore.getState()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const provider = composerProvider(preferences)

  const renderControls = (className: string) => (
    <ChatPreferenceControls
      availableProviders={availableProviders}
      selectedProvider={state.provider}
      model={state.model}
      modelOptions={state.modelOptions}
      onProviderChange={(next) => resetChatComposerFromProvider(composerId, next)}
      onModelChange={(_, model) => chooseModel(model)}
      modelLock={modelLock}
      onModelOptionChange={(change) => setComposerState(composerId, withModelOption(state, change, customModels))}
      planMode={state.planMode}
      onPlanModeChange={(planMode) => setChatComposerPlanMode(composerId, planMode)}
      includePlanMode={provider?.supportsPlanMode ?? false}
      className={className}
    >
      {environment ? <EnvironmentPicker choice={environment} provider={provider?.id ?? state.provider} /> : null}
    </ChatPreferenceControls>
  )

  return (
    <div className={cn("min-w-0 flex-1", foldsEarly ? "@max-3xl/composer:flex @max-3xl/composer:justify-end" : "@max-xl/composer:flex @max-xl/composer:justify-end")}>
      <div className={cn("hidden", foldsEarly ? "@3xl/composer:block" : "@xl/composer:block")}>{renderControls("justify-end md:justify-end")}</div>
      <Dialog open={open} onOpenChange={setOpen}>
        <Button
          ref={triggerRef}
          variant="none"
          size="none"
          className={cn(
            TOUCH_HIT_AREA,
            "min-w-0 gap-1.5 rounded-[9px] bg-secondary px-[9px] py-[7px] text-sm leading-[1.45] font-normal text-footer-text hover:bg-hover max-roomy:px-1.5 max-roomy:py-1.5 max-roomy:text-13",
            foldsEarly ? "@3xl/composer:hidden" : "@xl/composer:hidden",
          )}
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
        >
          <ProviderModelLabel provider={provider?.id ?? state.provider} label={modelLabelOf(provider, state.model)} chevron />
          <span className="sr-only">, {provider?.label ?? state.provider}, session settings</span>
        </Button>
        <DialogContent
          size="sm"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            triggerRef.current?.focus({ preventScroll: true })
          }}
        >
          <DialogHeader>
            <DialogTitle>Session settings</DialogTitle>
            <DialogDescription>Choose the provider, model, reasoning, context, permission mode, and run environment for this session.</DialogDescription>
          </DialogHeader>
          <DialogBody>{renderControls("flex-col items-stretch gap-2 *:min-h-11 *:bg-secondary")}</DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  )
}
