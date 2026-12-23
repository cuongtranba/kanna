import type { WebhookSummary } from "#shared/webhooks/types.ts"
import type { WebhookSecretReveal } from "#client/stores/webhooksStore.ts"

interface CreatedWebhook {
  hook: Pick<WebhookSummary, "id" | "name">
  secret: string | null
}

export function revealCreatedWebhookSecret(created: CreatedWebhook): WebhookSecretReveal {
  const { hook, secret } = created
  if (secret !== null) return { hookId: hook.id, hookName: hook.name, secret }
  throw new Error("The server did not return a secret")
}
