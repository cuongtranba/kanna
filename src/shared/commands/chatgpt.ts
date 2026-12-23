import { z } from "zod"
import {
  chatGptLoginOutcomeSchema,
  chatGptLoginStartResultSchema,
  chatGptLogoutResultSchema,
  chatGptOverviewSchema,
  chatGptSelectResultSchema,
} from "#shared/chatgpt/types.schema.ts"
import { defineCommand, defineCommands, noParams, REMOTE_ALLOWED } from "#shared/commands/define.ts"

export const chatgptCommands = defineCommands(
  defineCommand("chatgpt.status", {
    params: noParams,
    result: chatGptOverviewSchema,
    summary: "Read the ChatGPT advisor accounts: the selected profile, each profile's plan-usage state and whether a sign-in is waiting. Never returns tokens.",
    risk: "read",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chatgpt.startLogin", {
    params: z.object({ newAccount: z.boolean().describe("Sign in a different ChatGPT account instead of re-authorizing the selected one") }),
    result: chatGptLoginStartResultSchema,
    summary: "Begin Sign in with ChatGPT for the advisor: returns the sign-in URL and starts a loopback listener on the Kanna host for the redirect.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chatgpt.completeLogin", {
    params: z.object({ callbackUrl: z.string().describe("The full http://127.0.0.1:<port>/auth/callback?code=...&state=... address the browser landed on") }),
    result: chatGptLoginOutcomeSchema,
    summary: "Finish the ChatGPT advisor sign-in from the pasted redirect address when the browser is not on the Kanna host.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chatgpt.select", {
    params: z.object({ profileId: z.string() }),
    result: chatGptSelectResultSchema,
    summary: "Choose which signed-in ChatGPT account agents use for the advisor tools.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chatgpt.logout", {
    params: noParams,
    result: chatGptLogoutResultSchema,
    summary: "Revoke the selected ChatGPT account's refresh token and drop its tokens; the tokens are kept when the revoke fails.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
)
