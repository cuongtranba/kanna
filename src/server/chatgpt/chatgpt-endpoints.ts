import { CLI_COMMAND } from "../../shared/branding"

export interface ChatGptEndpoints {
  issuer: string
  authorize: string
  token: string
  revoke: string
  jwks: string
  apiBase: string
  resource: string
}

export const CHATGPT_ENDPOINTS: ChatGptEndpoints = {
  issuer: "https://auth.openai.com",
  authorize: "https://auth.openai.com/api/accounts/authorize",
  token: "https://auth.openai.com/api/accounts/oauth/token",
  revoke: "https://auth.openai.com/api/accounts/oauth/revoke",
  jwks: "https://auth.openai.com/.well-known/jwks.json",
  apiBase: "https://api.openai.com/v1",
  resource: "https://api.openai.com/v1",
}

export const PLAN_USAGE_SCOPE = "chatgpt.tokens.use.direct"
export const CHATGPT_SCOPES: readonly string[] = ["openid", "profile", "email", "offline_access", "resource.invoke", PLAN_USAGE_SCOPE]
export const CHATGPT_DYNAMIC_CLIENT_ID = "dynamic_agent_client"
export const CHATGPT_ISSUED_CLIENT_PREFIX = "oaiapp_"
export const CHATGPT_AGENT_NAME = "Kanna"
export const CHATGPT_DEFAULT_PORT = 1457
export const CHATGPT_CALLBACK_PATH = "/auth/callback"
export const CHATGPT_LOGIN_WAIT_MS = 10 * 60_000
export const CHATGPT_SIGN_IN_STEPS = `run "${CLI_COMMAND} chatgpt login" or open Settings → ChatGPT`
