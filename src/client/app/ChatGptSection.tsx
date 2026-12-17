import { useCallback, useMemo } from "react"
import { Check, CircleAlert, ExternalLink, MessageSquareQuote } from "lucide-react"
import { CHATGPT_USAGE_SETTINGS_HINT, CHATGPT_USAGE_SETTINGS_URL } from "#shared/chatgpt/usage-settings.ts"
import type { ChatGptLoginOutcome, ChatGptLoginStartResult, ChatGptLogoutResult, ChatGptOverview } from "#shared/chatgpt/types.schema.ts"
import { Button } from "#client/components/ui/button.tsx"
import { StateMarkLabel } from "#client/components/ui/state-mark.tsx"
import { SettingsEmptyState, SettingsList } from "#client/components/settings/SettingsList.tsx"
import { clipboardAdapter } from "#client/adapters/clipboard.adapter.ts"
import { sendCommandWithFeedback, surfaceErrorIn } from "#client/lib/commandFeedback.ts"
import { chatGptConnectLabel, chatGptSignIn, chatGptStateLabel, chatGptStateTone, selectedChatGptProfile } from "#client/lib/chatGptView.ts"
import { cn } from "#client/lib/utils.ts"
import { selectChatGptOverview, useChatGptStore } from "#client/stores/chatGptStore.ts"
import { copyWithFeedback, useCopied } from "#client/stores/copyFeedbackStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"
import { McpOAuthSignInPanel } from "#client/app/McpOAuthSignInPanel.tsx"

const START_KEY = pendingActionKey("chatgpt.startLogin")
const ADD_KEY = pendingActionKey("chatgpt.startLogin", "new")
const COMPLETE_KEY = pendingActionKey("chatgpt.completeLogin")
const LOGOUT_KEY = pendingActionKey("chatgpt.logout")
const COPY_KEY = pendingActionKey("chatgpt.copySignInUrl")
const EXPIRED_NOTICE = "That address belongs to another or an already used sign-in; paste the address from the latest attempt."

export interface ChatGptCommands {
  startLogin: (newAccount: boolean) => Promise<ChatGptLoginStartResult>
  completeLogin: (callbackUrl: string) => Promise<ChatGptLoginOutcome>
  select: (profileId: string) => Promise<boolean>
  logout: () => Promise<ChatGptLogoutResult>
}

function useChatGptCommands(): ChatGptCommands {
  const socket = useOptionalKannaSocket()
  return useMemo(
    () => ({
      startLogin: (newAccount) => sendCommandWithFeedback(socket, { type: "chatgpt.startLogin", newAccount }),
      completeLogin: (callbackUrl) => sendCommandWithFeedback(socket, { type: "chatgpt.completeLogin", callbackUrl }),
      select: async (profileId) => (await sendCommandWithFeedback(socket, { type: "chatgpt.select", profileId })).ok,
      logout: () => sendCommandWithFeedback(socket, { type: "chatgpt.logout" }),
    }),
    [socket],
  )
}

function UsageLink() {
  return (
    <a href={CHATGPT_USAGE_SETTINGS_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline underline-offset-2">
      {CHATGPT_USAGE_SETTINGS_HINT}
      <ExternalLink className="h-3 w-3" aria-hidden />
    </a>
  )
}

function AccountRow({ profile, selected, onSelect }: { profile: ChatGptOverview["profiles"][number]; selected: boolean; onSelect: (profileId: string) => void }) {
  const selecting = usePendingAction(pendingActionKey("chatgpt.select", profile.id))
  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 truncate text-sm font-medium text-foreground">{profile.email ?? "ChatGPT account"}</span>
          {selected ? <span className="shrink-0 rounded-sm bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">Selected</span> : null}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <StateMarkLabel tone={chatGptStateTone(profile.state)} label={chatGptStateLabel(profile.state)} />
          {selected || profile.state === "reauth_required" ? null : (
            <Button variant="outline" size="sm" pending={selecting} onClick={() => onSelect(profile.id)}>
              Use this account
            </Button>
          )}
        </div>
      </div>
      {profile.state === "plan_usage_disabled" ? (
        <p className="text-xs text-warning-text">
          Plan usage was not granted, so agents cannot use this account yet. Re-authorize and approve plan usage, then check <UsageLink />.
        </p>
      ) : null}
    </li>
  )
}

function SignInNotice({ notice, failure }: { notice: string | null; failure: string | null }) {
  const message = notice ?? failure
  if (message === null) return null
  return (
    <p className="flex items-start gap-1.5 text-xs text-destructive-text" role="alert">
      <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">Sign-in did not finish: {message}</span>
    </p>
  )
}

function ConnectedNotice({ email, planUsage }: { email: string | null; planUsage: boolean }) {
  return (
    <p className={cn("flex items-start gap-1.5 text-xs", planUsage ? "text-success-text" : "text-warning-text")} role="status">
      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">
        {planUsage
          ? `Signed in as ${email ?? "your ChatGPT account"}. Agents get chatgpt_ask in chats you start from now on.`
          : `Signed in as ${email ?? "your ChatGPT account"}, but plan usage was not granted. Re-authorize and approve it.`}
      </span>
    </p>
  )
}

export function ChatGptSection({ commands }: { commands: ChatGptCommands }) {
  const overview = useChatGptStore(selectChatGptOverview)
  const session = useChatGptStore((s) => s.session)
  const pasteShown = useChatGptStore((s) => s.pasteShown)
  const callbackInput = useChatGptStore((s) => s.callbackInput)
  const notice = useChatGptStore((s) => s.notice)
  const beginSession = useChatGptStore((s) => s.beginSession)
  const showPaste = useChatGptStore((s) => s.showPaste)
  const setCallbackInput = useChatGptStore((s) => s.setCallbackInput)
  const setNotice = useChatGptStore((s) => s.setNotice)
  const starting = usePendingAction(START_KEY)
  const adding = usePendingAction(ADD_KEY)
  const completing = usePendingAction(COMPLETE_KEY)
  const signingOut = usePendingAction(LOGOUT_KEY)
  const copyPending = usePendingAction(COPY_KEY)
  const copied = useCopied(COPY_KEY)

  const signIn = chatGptSignIn(overview, session)
  const selected = selectedChatGptProfile(overview)
  const connectLabel = chatGptConnectLabel(overview)
  const canSignOut = selected !== null && selected.state !== "reauth_required"

  const startLogin = useCallback(
    (newAccount: boolean) => surfaceErrorIn(setNotice, async () => beginSession(await commands.startLogin(newAccount))),
    [commands, beginSession, setNotice],
  )
  const completeLogin = useCallback(
    () =>
      surfaceErrorIn(setNotice, async () => {
        const outcome = await commands.completeLogin(callbackInput)
        if (outcome.kind === "expired") setNotice(EXPIRED_NOTICE)
        if (outcome.kind === "failed") setNotice(outcome.message)
      }),
    [commands, callbackInput, setNotice],
  )
  const selectProfile = useCallback(
    (profileId: string) =>
      runPendingAction(pendingActionKey("chatgpt.select", profileId), () => surfaceErrorIn(setNotice, () => commands.select(profileId))),
    [commands, setNotice],
  )
  const signOut = useCallback(
    () =>
      surfaceErrorIn(setNotice, async () => {
        const result = await commands.logout()
        if (!result.ok) setNotice(`Sign-out failed and your tokens were kept: ${result.message}`)
      }),
    [commands, setNotice],
  )
  const copySignInUrl = useCallback(
    (url: string) => copyWithFeedback(COPY_KEY, () => clipboardAdapter.writeText(url)),
    [],
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-medium">ChatGPT</h2>
        <p className="max-w-[65ch] text-sm text-muted-foreground">
          Let agents ask GPT for a second opinion with chatgpt_ask and chatgpt_list_models, paid by your ChatGPT plan. Usage counts against the same limits as your other ChatGPT apps, see <UsageLink />. Agents pick the tools up in chats started after you connect.
        </p>
      </div>

      {overview.profiles.length === 0 ? (
        <SettingsEmptyState icon={MessageSquareQuote} message="No ChatGPT account is connected yet." />
      ) : (
        <SettingsList>
          {overview.profiles.map((profile) => (
            <AccountRow key={profile.id} profile={profile} selected={profile.id === overview.selectedProfileId} onSelect={selectProfile} />
          ))}
        </SettingsList>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {connectLabel === null ? null : (
          <Button size="sm" pending={starting} onClick={() => runPendingAction(START_KEY, () => startLogin(false))}>
            {connectLabel}
          </Button>
        )}
        {overview.profiles.length === 0 ? null : (
          <Button variant="outline" size="sm" pending={adding} onClick={() => runPendingAction(ADD_KEY, () => startLogin(true))}>
            Add another account
          </Button>
        )}
        {canSignOut ? (
          <Button variant="ghost" size="sm" pending={signingOut} onClick={() => runPendingAction(LOGOUT_KEY, signOut)}>
            Sign out
          </Button>
        ) : null}
      </div>

      {signIn.kind === "waiting" ? (
        <McpOAuthSignInPanel
          authFlowUrl={signIn.session.authorizeUrl}
          redirectUri={signIn.session.redirectUri}
          callbackListening={signIn.session.callbackListening}
          showCallbackPaste={pasteShown}
          callbackInput={callbackInput}
          completing={completing}
          copyPending={copyPending}
          copied={copied}
          onCopyUrl={() => runPendingAction(COPY_KEY, () => copySignInUrl(signIn.session.authorizeUrl))}
          onShowPaste={showPaste}
          onCallbackInputChange={setCallbackInput}
          onComplete={() => runPendingAction(COMPLETE_KEY, completeLogin)}
          redirectPlaceholder={`${signIn.session.redirectUri}?code=…&state=…`}
          redirectHint={
            <p className="text-xs text-muted-foreground break-words">
              Is your browser on another machine than this Kanna server? After you approve, it lands on a{" "}
              <span className="font-mono break-all">{signIn.session.redirectUri}</span> page that fails to load. That is expected: copy the full address from the address bar and paste it here.
            </p>
          }
        />
      ) : null}
      {signIn.kind === "connected" ? <ConnectedNotice email={signIn.email} planUsage={signIn.planUsage} /> : null}
      <SignInNotice notice={notice} failure={signIn.kind === "failed" ? signIn.message : null} />
    </div>
  )
}

export function ChatGptSettingsBranch() {
  return <ChatGptSection commands={useChatGptCommands()} />
}
