import { Trash2, FlaskConical, Power, PowerOff } from "lucide-react"
import {
  type ClaudeAuthSettings,
  type OAuthTokenEntry,
  OAUTH_TOKEN_BASE_URL_MAX,
  OAUTH_TOKEN_MAX_CONCURRENT_MIN,
  clampTokenConcurrency,
} from "#shared/types.ts"
import { BASE_URL_SCHEME_MESSAGE, parseBaseUrlDraft } from "#shared/anthropic-base-url.ts"
import { claudeCredentialKind } from "#shared/claude-credential.ts"
import { maskToken } from "#client/lib/oauthTokenMask.ts"
import { Input } from "#client/components/ui/input.tsx"
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "#client/components/ui/tooltip.tsx"
import { HoverHint, TruncatedText } from "#client/components/ui/truncated-text.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useOAuthTokenPoolCardStore } from "#client/stores/oauthTokenPoolCardStore.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"


function formatLimitedUntil(msUntilReset: number): string {
  if (msUntilReset <= 0) return "reset now"
  const totalSec = Math.ceil(msUntilReset / 1000)
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  if (min < 60) return `reset in ${min}m ${sec.toString().padStart(2, "0")}s`
  const hr = Math.floor(min / 60)
  const remMin = min % 60
  return `reset in ${hr}h ${remMin.toString().padStart(2, "00")}m`
}


interface TokenRowPorts {
  timer?: TimerPort
}

export interface OAuthTokenPoolCardProps {
  tokens: OAuthTokenEntry[]
  concurrencyDefault: number
  onWrite: (patch: Partial<ClaudeAuthSettings>) => Promise<void>
  onTest: (token: string, baseUrl?: string) => Promise<{ ok: boolean; error: string | null }>
  now?: number
  ports?: TokenRowPorts
}


function StatusPill({ entry, now }: { entry: OAuthTokenEntry; now: number }) {
  if (entry.status === "active") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="size-1.5 rounded-full bg-muted-foreground/50" aria-hidden="true" />
        Active
      </span>
    )
  }

  if (entry.status === "limited") {
    const countdown =
      entry.limitedUntil !== null ? formatLimitedUntil(entry.limitedUntil - now) : null
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
        <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
        Limited
        {countdown !== null && (
          <>
            {" "}
            (<span className="tabular-nums">{countdown}</span>)
          </>
        )}
      </span>
    )
  }

  if (entry.status === "disabled") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground/60">
        <span className="size-1.5 rounded-full bg-muted-foreground/30" aria-hidden="true" />
        Disabled
      </span>
    )
  }

  const message = entry.lastErrorMessage ?? "Unknown error"
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex cursor-default items-center gap-1.5 text-xs text-destructive">
            <span className="size-1.5 rounded-full bg-destructive" aria-hidden="true" />
            Error
            <span className="sr-only">{message}</span>
          </span>
        </TooltipTrigger>
        <TooltipContent aria-hidden="true">{message}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}


const TEST_RESULT_VISIBLE_MS = 3000

function BaseUrlError() {
  return <div className="mt-1 text-xs text-destructive">{BASE_URL_SCHEME_MESSAGE}</div>
}

function TokenRow({
  entry,
  now,
  isCurrent,
  concurrencyDefault,
  onRemove,
  onToggleDisabled,
  onTest,
  onChangeMaxConcurrent,
  onChangeBaseUrl,
  ports,
}: {
  entry: OAuthTokenEntry
  now: number
  isCurrent: boolean
  concurrencyDefault: number
  onRemove: () => Promise<void>
  onToggleDisabled: () => Promise<void>
  onTest: (token: string, baseUrl?: string) => Promise<{ ok: boolean; error: string | null }>
  onChangeMaxConcurrent: (id: string, value: number) => Promise<void>
  onChangeBaseUrl: (id: string, value: string) => Promise<void>
  ports?: TokenRowPorts
}) {
  const timer = ports?.timer ?? timerAdapter

  const tokenRowStates = useOAuthTokenPoolCardStore((state) => state.tokenRowStates)
  const setTokenRowTesting = useOAuthTokenPoolCardStore((state) => state.setTokenRowTesting)
  const setTokenRowTestResult = useOAuthTokenPoolCardStore((state) => state.setTokenRowTestResult)
  const baseUrlDrafts = useOAuthTokenPoolCardStore((state) => state.baseUrlDrafts)
  const setBaseUrlDraft = useOAuthTokenPoolCardStore((state) => state.setBaseUrlDraft)

  const rowState = tokenRowStates[entry.id]
  const testResult = rowState?.testResult ?? null
  const testing = rowState?.testing ?? false
  const baseUrlValue = baseUrlDrafts[entry.id] ?? entry.baseUrl ?? ""
  const baseUrlInvalid = parseBaseUrlDraft(baseUrlValue, OAUTH_TOKEN_BASE_URL_MAX).kind === "invalid"

  const removeKey = pendingActionKey("oauthPool.remove", entry.id)
  const toggleKey = pendingActionKey("oauthPool.toggle", entry.id)
  const concurrencyKey = pendingActionKey("oauthPool.concurrency", entry.id)
  const baseUrlKey = pendingActionKey("oauthPool.baseUrl", entry.id)
  const testKey = pendingActionKey("oauthPool.test", entry.id)
  const removing = usePendingAction(removeKey)
  const toggling = usePendingAction(toggleKey)
  const concurrencySaving = usePendingAction(concurrencyKey)
  const baseUrlSaving = usePendingAction(baseUrlKey)

  const commitBaseUrl = () => runPendingAction(baseUrlKey, () => onChangeBaseUrl(entry.id, baseUrlValue))

  const handleBaseUrlKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") event.currentTarget.blur()
  }

  const handleTest = async () => {
    setTokenRowTesting(entry.id, true)
    setTokenRowTestResult(entry.id, null)
    try {
      const res = await onTest(entry.token, entry.baseUrl)
      const label = res.ok ? "OK" : (res.error ?? "Error")
      setTokenRowTestResult(entry.id, label)
    } catch {
      setTokenRowTestResult(entry.id, "Error")
    } finally {
      setTokenRowTesting(entry.id, false)
      timer.setTimeout(() => setTokenRowTestResult(entry.id, null), TEST_RESULT_VISIBLE_MS)
    }
  }

  const isDisabled = entry.status === "disabled"
  const ToggleIcon = isDisabled ? Power : PowerOff
  const effectiveCap = entry.maxConcurrent ?? concurrencyDefault

  return (
    <div className="border-t border-border py-3">
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="min-w-0 flex-1 basis-36">
        <div className="flex min-w-0 items-center gap-2">
          <TruncatedText
            inline
            tooltip={entry.label}
            className={`min-w-0 text-sm font-medium ${isDisabled ? "text-muted-foreground/60" : "text-foreground"}`}
          >
            {entry.label}
          </TruncatedText>
          {isCurrent && (
            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-xs font-medium tracking-wide text-primary">
              In use
            </span>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <StatusPill entry={entry} now={now} />
          <code className="whitespace-nowrap text-xs font-mono text-muted-foreground">{maskToken(entry.token)}</code>
          <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-border px-1.5 py-0.5 text-xs font-medium tracking-wide text-muted-foreground">
            {claudeCredentialKind(entry.token) === "api-key" ? "API key" : "OAuth"}
          </span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <HoverHint label="Maximum concurrent sessions sharing this token. Higher = risks Anthropic rate limits.">
        <label className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <span>Concurrent</span>
          {concurrencySaving ? <Spinner className="size-3" /> : null}
          <Input
            type="number"
            value={effectiveCap}
            readOnly={concurrencySaving}
            aria-busy={concurrencySaving || undefined}
            onChange={(e) => runPendingAction(concurrencyKey, () => onChangeMaxConcurrent(entry.id, clampTokenConcurrency(Number(e.target.value))))}
            min={OAUTH_TOKEN_MAX_CONCURRENT_MIN}
            aria-label="Max concurrent sessions"
            className="h-7 w-16 text-xs tabular-nums"
            disabled={isDisabled}
          />
        </label>
        </HoverHint>
        {testResult !== null && (
          <span className="text-xs text-muted-foreground">{testResult}</span>
        )}
        <button
          type="button"
          aria-label="Test"
          onClick={() => runPendingAction(testKey, handleTest)}
          disabled={testing || isDisabled}
          aria-busy={testing || undefined}
          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          {testing ? <Spinner className="size-3" /> : <FlaskConical className="size-3" aria-hidden="true" />}
          Test
        </button>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={isDisabled ? "Enable" : "Disable"}
                onClick={() => runPendingAction(toggleKey, onToggleDisabled)}
                disabled={toggling}
                aria-busy={toggling || undefined}
                className="rounded p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
              >
                {toggling ? <Spinner /> : <ToggleIcon aria-hidden="true" className="size-3.5" />}
                <span className="sr-only">{isDisabled ? "Enable" : "Disable"}</span>
              </button>
            </TooltipTrigger>
            <TooltipContent>{isDisabled ? "Enable" : "Disable"}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <button
          type="button"
          aria-label="Remove"
          onClick={() => runPendingAction(removeKey, onRemove)}
          disabled={removing}
          aria-busy={removing || undefined}
          className="rounded p-1 text-muted-foreground transition-colors hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
        >
          {removing ? <Spinner /> : <Trash2 className="size-3.5" aria-hidden="true" />}
          <span className="sr-only">Remove</span>
        </button>
      </div>
    </div>

    <HoverHint label="Anthropic API endpoint this token authenticates against. Leave empty for the default api.anthropic.com; set it to route this credential through a proxy.">
    <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
      <span className="shrink-0">Base URL</span>
      {baseUrlSaving ? <Spinner className="size-3" /> : null}
      <Input
        value={baseUrlValue}
        readOnly={baseUrlSaving}
        aria-busy={baseUrlSaving || undefined}
        onChange={(e) => setBaseUrlDraft(entry.id, e.target.value)}
        onBlur={commitBaseUrl}
        onKeyDown={handleBaseUrlKeyDown}
        placeholder="(default)"
        maxLength={OAUTH_TOKEN_BASE_URL_MAX}
        aria-label={`Anthropic base URL for ${entry.label}`}
        className="h-7 flex-1 text-xs font-mono"
        disabled={isDisabled}
      />
    </label>
    </HoverHint>
    {baseUrlInvalid && <BaseUrlError />}
    </div>
  )
}


function AddTokenForm({
  tokens,
  onWrite,
}: {
  tokens: OAuthTokenEntry[]
  onWrite: OAuthTokenPoolCardProps["onWrite"]
}) {
  const addLabel = useOAuthTokenPoolCardStore((state) => state.addLabel)
  const addToken = useOAuthTokenPoolCardStore((state) => state.addToken)
  const addBaseUrl = useOAuthTokenPoolCardStore((state) => state.addBaseUrl)
  const addSubmitting = useOAuthTokenPoolCardStore((state) => state.addSubmitting)
  const setAddLabel = useOAuthTokenPoolCardStore((state) => state.setAddLabel)
  const setAddToken = useOAuthTokenPoolCardStore((state) => state.setAddToken)
  const setAddBaseUrl = useOAuthTokenPoolCardStore((state) => state.setAddBaseUrl)
  const setAddSubmitting = useOAuthTokenPoolCardStore((state) => state.setAddSubmitting)
  const resetAddForm = useOAuthTokenPoolCardStore((state) => state.resetAddForm)

  const addBaseUrlDraft = parseBaseUrlDraft(addBaseUrl, OAUTH_TOKEN_BASE_URL_MAX)
  const addBaseUrlInvalid = addBaseUrlDraft.kind === "invalid"
  const canSubmit =
    addLabel.trim().length > 0 && addToken.trim().length > 0 && !addBaseUrlInvalid && !addSubmitting

  const handleAdd = async () => {
    if (!canSubmit) return
    setAddSubmitting(true)
    try {
      const newEntry: OAuthTokenEntry = {
        id: crypto.randomUUID(),
        label: addLabel.trim(),
        token: addToken.trim(),
        status: "active",
        limitedUntil: null,
        lastUsedAt: null,
        lastErrorAt: null,
        lastErrorMessage: null,
        addedAt: Date.now(),
        ...(addBaseUrlDraft.kind === "url" ? { baseUrl: addBaseUrlDraft.url } : {}),
      }
      await onWrite({ tokens: [...tokens, newEntry] })
      resetAddForm()
    } finally {
      setAddSubmitting(false)
    }
  }

  return (
    <div className="border-t border-border pt-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-3">
        <div className="flex-1">
          <Input
            value={addLabel}
            onChange={(e) => setAddLabel(e.target.value)}
            placeholder="e.g. personal"
            maxLength={64}
            className="text-sm"
            aria-label="Token label"
          />
        </div>
        <div className="flex-[2]">
          <Input
            value={addToken}
            onChange={(e) => setAddToken(e.target.value)}
            type="password"
            notLoginCredential
            placeholder="sk-ant-oat01-… or sk-ant-api03-…"
            maxLength={1024}
            className="text-sm font-mono"
            aria-label="Token or API key"
          />
        </div>
        <button
          type="button"
          onClick={() => runPendingAction("oauthPool.add", handleAdd)}
          disabled={!canSubmit}
          aria-busy={addSubmitting || undefined}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          {addSubmitting ? <Spinner /> : null}
          Add token
        </button>
      </div>
      <div className="mt-2">
        <Input
          value={addBaseUrl}
          onChange={(e) => setAddBaseUrl(e.target.value)}
          placeholder="Base URL — leave empty for api.anthropic.com"
          maxLength={OAUTH_TOKEN_BASE_URL_MAX}
          className="text-sm font-mono"
          aria-label="Anthropic base URL"
        />
        {addBaseUrlInvalid && <BaseUrlError />}
      </div>
    </div>
  )
}


export function OAuthTokenPoolCard({
  tokens,
  concurrencyDefault,
  onWrite,
  onTest,
  now: nowProp,
  ports,
}: OAuthTokenPoolCardProps) {
  // eslint-disable-next-line react-hooks/purity
  const now = nowProp ?? Date.now()

  const clearBaseUrlDraft = useOAuthTokenPoolCardStore((state) => state.clearBaseUrlDraft)

  const currentId = tokens.reduce<OAuthTokenEntry | null>(
    (m, t) => (t.lastUsedAt !== null && (m === null || t.lastUsedAt > (m.lastUsedAt ?? 0)) ? t : m),
    null,
  )?.id ?? null

  const handleRemove = (id: string) => onWrite({ tokens: tokens.filter((t) => t.id !== id) })

  const handleToggleDisabled = (id: string) => onWrite({
    tokens: tokens.map((t) =>
      t.id === id
        ? { ...t, status: t.status === "disabled" ? "active" : "disabled" }
        : t,
    ),
  })

  const handleChangeMaxConcurrent = (id: string, value: number) => onWrite({
    tokens: tokens.map((t) =>
      t.id === id ? { ...t, maxConcurrent: value } : t,
    ),
  })

  const handleChangeBaseUrl = async (id: string, value: string) => {
    const entry = tokens.find((t) => t.id === id)
    if (!entry) return
    const draft = parseBaseUrlDraft(value, OAUTH_TOKEN_BASE_URL_MAX)
    if (draft.kind === "invalid") return
    const normalized = draft.kind === "url" ? draft.url : null
    clearBaseUrlDraft(id)
    if (normalized === (entry.baseUrl ?? null)) return
    await onWrite({
      tokens: tokens.map((t) => {
        if (t.id !== id) return t
        const { baseUrl: _dropped, ...withoutBaseUrl } = t
        return normalized === null ? withoutBaseUrl : { ...t, baseUrl: normalized }
      }),
    })
  }

  const defaultSaving = usePendingAction("oauthPool.concurrencyDefault")
  const handleChangeGlobalDefault = (value: number) => {
    runPendingAction("oauthPool.concurrencyDefault", () => onWrite({ concurrencyDefault: clampTokenConcurrency(value) }))
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3 pb-3">
        <HoverHint label="Default concurrent-session cap applied to any token whose row does not override it. Sharing across N sessions burns Anthropic quota and risks 429s.">
        <label className="flex flex-col gap-0.5 text-sm">
          <span className="font-medium text-foreground">Default concurrency per token</span>
          <span className="text-xs text-muted-foreground">Cap for tokens without an explicit per-row override. Minimum {OAUTH_TOKEN_MAX_CONCURRENT_MIN}, no upper limit.</span>
        </label>
        </HoverHint>
        {defaultSaving ? <Spinner className="ml-auto text-muted-foreground" /> : null}
        <Input
          type="number"
          value={concurrencyDefault}
          readOnly={defaultSaving}
          aria-busy={defaultSaving || undefined}
          onChange={(e) => handleChangeGlobalDefault(Number(e.target.value))}
          min={OAUTH_TOKEN_MAX_CONCURRENT_MIN}
          aria-label="Default concurrency per token"
          className="h-8 w-16 text-sm"
        />
      </div>
      {tokens.map((entry) => (
        <TokenRow
          key={entry.id}
          entry={entry}
          now={now}
          isCurrent={entry.id === currentId}
          concurrencyDefault={concurrencyDefault}
          onRemove={() => handleRemove(entry.id)}
          onToggleDisabled={() => handleToggleDisabled(entry.id)}
          onTest={onTest}
          onChangeMaxConcurrent={handleChangeMaxConcurrent}
          onChangeBaseUrl={handleChangeBaseUrl}
          ports={ports}
        />
      ))}

      <AddTokenForm tokens={tokens} onWrite={onWrite} />
    </div>
  )
}
