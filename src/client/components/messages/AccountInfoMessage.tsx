import { ChevronRight } from "lucide-react"
import type { AccountInfo, TranscriptMessageOf } from "#shared/types.ts"
import { MetaCodeBlock, MetaRow, VerticalLineContainer } from "#client/components/messages/shared.tsx"
import { cn } from "#client/lib/utils.ts"
import { createToggleStore } from "#client/lib/createToggleStore.ts"

const AccountInfoMessageStore = createToggleStore("AccountInfoMessage")

interface Props {
  message: TranscriptMessageOf<"account_info">
}

const TOKEN_SOURCE_LABEL: Record<string, string> = {
  "kanna-oauth-pool": "Pool token",
  "claude-pro": "Claude Pro",
  "claude-max": "Claude Max",
  openrouter: "OpenRouter",
  custom: "Custom endpoint",
}

function describeSource(tokenSource?: string, apiKeySource?: string): string | null {
  if (tokenSource) return TOKEN_SOURCE_LABEL[tokenSource] ?? tokenSource
  if (apiKeySource) return `API key (${apiKeySource})`
  return null
}

export function hasAccountDetails(accountInfo: AccountInfo): boolean {
  const { email, organization, subscriptionType, tokenSource, apiKeySource, oauthKeyMasked } = accountInfo
  return [email, organization, subscriptionType, tokenSource, apiKeySource, oauthKeyMasked]
    .some((field) => field !== undefined && field.length > 0)
}

function AccountInfoMessageInner({ message }: Props) {
  const { organization, tokenSource, apiKeySource, subscriptionType, email, oauthKeyMasked } = message.accountInfo
  const primaryKey = oauthKeyMasked ?? organization ?? email ?? "Unknown account"
  const sourceLabel = describeSource(tokenSource, apiKeySource)
  const expanded = AccountInfoMessageStore.useScopedStore((s) => s.value)
  const setExpanded = AccountInfoMessageStore.useScopedStore((s) => s.set)

  return (
    <MetaRow>
      <div className="flex w-full min-w-0 flex-col">
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          className="flex min-w-0 max-w-full items-center gap-1.5 self-start rounded-[7px] text-left text-12 leading-[18px] text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none"
        >
          <span className="shrink-0">Account</span>
          <span className="min-w-0 truncate font-mono text-footer-text">{primaryKey}</span>
          {sourceLabel ? (
            <>
              <span className="shrink-0" aria-hidden>·</span>
              <span className="min-w-0 max-w-[45%] truncate">{sourceLabel}</span>
            </>
          ) : null}
          <ChevronRight
            aria-hidden
            strokeWidth={1.7}
            className={cn(
              "size-3 shrink-0 text-chevron transition-transform duration-200 motion-reduce:transition-none",
              expanded && "rotate-90"
            )}
          />
        </button>
        {expanded ? (
          <VerticalLineContainer className="mt-2 mb-1 text-xs">
            <div className="flex flex-col gap-3">
              <MetaCodeBlock label="OAuth key" copyText={primaryKey}>
                <code className="block text-xs whitespace-pre-wrap break-all">{primaryKey}</code>
              </MetaCodeBlock>
              <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5">
                {sourceLabel ? (
                  <>
                    <dt className="text-muted-foreground">Source</dt>
                    <dd className="text-foreground/90">{sourceLabel}</dd>
                  </>
                ) : null}
                {subscriptionType ? (
                  <>
                    <dt className="text-muted-foreground">Plan</dt>
                    <dd className="text-foreground/90">{subscriptionType}</dd>
                  </>
                ) : null}
                {email ? (
                  <>
                    <dt className="text-muted-foreground">Email</dt>
                    <dd className="font-mono break-all text-foreground/90">{email}</dd>
                  </>
                ) : null}
                {organization ? (
                  <>
                    <dt className="text-muted-foreground">Organization</dt>
                    <dd className="text-foreground/90">{organization}</dd>
                  </>
                ) : null}
              </dl>
            </div>
          </VerticalLineContainer>
        ) : null}
      </div>
    </MetaRow>
  )
}

export function AccountInfoMessage({ message }: Props) {
  return (
    <AccountInfoMessageStore.Provider init={false}>
      <AccountInfoMessageInner message={message} />
    </AccountInfoMessageStore.Provider>
  )
}
