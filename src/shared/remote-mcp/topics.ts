import type { JsonValue } from "#shared/json.ts"
import type { SubscriptionTopic } from "#shared/protocol.ts"
import { subscriptionTopicSchema } from "#shared/protocol.schema.ts"

export function parseSubscriptionTopic(value: JsonValue): SubscriptionTopic | null {
  const result = subscriptionTopicSchema.safeParse(value)
  return result.success ? result.data : null
}
