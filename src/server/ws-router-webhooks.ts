import type { ClientCommand, ServerEnvelope } from "#shared/protocol.ts"
import type { ProviderCatalogEntry } from "#shared/provider-model-types.ts"
import { ackResult } from "#server/ws-router-ack.ts"
import { mergeWebhookModel, validateWebhookModel } from "#shared/webhooks/validate.ts"
import type { WebhookMutation, WebhookRegistry } from "#server/webhooks/webhook-registry.ts"

function unwrap<T>(outcome: WebhookMutation<T>): T {
  if (!outcome.ok) throw new Error(outcome.errors.join("; "))
  return outcome.value
}

function requireValidModel(errors: string[]) {
  if (errors.length > 0) throw new Error(errors.join("; "))
}

async function run(
  registry: WebhookRegistry,
  command: ClientCommand,
  id: string,
  providerCatalog: () => readonly ProviderCatalogEntry[],
): Promise<ServerEnvelope | null> {
  switch (command.type) {
    case "webhooks.create":
      requireValidModel(validateWebhookModel(command.input, providerCatalog()))
      return ackResult(id, command, unwrap(await registry.create(command.input)))
    case "webhooks.update": {
      const existing = registry.resolve(command.id)
      if (existing) requireValidModel(validateWebhookModel(mergeWebhookModel(existing, command.patch), providerCatalog()))
      return ackResult(id, command, { hook: unwrap(await registry.update(command.id, command.patch)) })
    }
    case "webhooks.rotateSecret":
      return ackResult(id, command, unwrap(await registry.rotateSecret(command.id)))
    case "webhooks.delete":
      return ackResult(id, command, { ok: await registry.delete(command.id) })
    default:
      return null
  }
}

export async function handleWebhooksCommand(
  registry: WebhookRegistry | undefined,
  send: (envelope: ServerEnvelope) => void,
  command: ClientCommand,
  id: string,
  providerCatalog: () => readonly ProviderCatalogEntry[],
): Promise<boolean> {
  if (!command.type.startsWith("webhooks.")) return false
  if (!registry) throw new Error("Webhooks are not available on this server")
  const envelope = await run(registry, command, id, providerCatalog)
  if (envelope === null) return false
  send(envelope)
  return true
}
