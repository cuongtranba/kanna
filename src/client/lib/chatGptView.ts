import type { ChatGptLoginStartResult, ChatGptOverview, ChatGptProfileState } from "#shared/chatgpt/types.schema.ts"
import type { StatusTone } from "#client/lib/statusLabel.ts"

type ChatGptProfile = ChatGptOverview["profiles"][number]

const LABEL: Record<ChatGptProfileState, string> = {
  plan_usage_enabled: "Plan usage on",
  plan_usage_disabled: "Plan usage off",
  reauth_required: "Sign-in needed",
}

const TONE: Record<ChatGptProfileState, StatusTone> = {
  plan_usage_enabled: "active",
  plan_usage_disabled: "attention",
  reauth_required: "destructive",
}

export type ChatGptSignIn =
  | { kind: "idle" }
  | { kind: "waiting"; session: ChatGptLoginStartResult }
  | { kind: "connected"; email: string | null; planUsage: boolean }
  | { kind: "failed"; message: string }

export function chatGptStateLabel(state: ChatGptProfileState): string {
  return LABEL[state]
}

export function chatGptStateTone(state: ChatGptProfileState): StatusTone {
  return TONE[state]
}

export function selectedChatGptProfile(overview: ChatGptOverview): ChatGptProfile | null {
  return overview.profiles.find((profile) => profile.id === overview.selectedProfileId) ?? null
}

export function chatGptConnectLabel(overview: ChatGptOverview): string | null {
  const selected = selectedChatGptProfile(overview)
  if (selected === null) return "Connect ChatGPT"
  return selected.state === "plan_usage_enabled" ? null : "Re-authorize"
}

export function chatGptSignIn(overview: ChatGptOverview, session: ChatGptLoginStartResult | null): ChatGptSignIn {
  if (session === null) return { kind: "idle" }
  if (overview.loginPending) return { kind: "waiting", session }
  const last = overview.lastLogin
  if (last === null) return { kind: "idle" }
  return last.kind === "connected" ? { kind: "connected", email: last.email, planUsage: last.planUsage } : { kind: "failed", message: last.message }
}
