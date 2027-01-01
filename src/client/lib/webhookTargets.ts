import type { ProviderCatalogEntry } from "#shared/provider-model-types.ts"
import type { SidebarData } from "#shared/types.ts"
import { encodeInboundModelChoice } from "#shared/inbound/handler.ts"
import type { WebhookConfig } from "#shared/webhooks/types.ts"
import type { SearchableOption } from "#client/components/ui/searchable-select.tsx"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"

export interface WebhookTargetOption {
  value: string
  label: string
  hint?: string
}

export interface InboundTargets {
  chats: WebhookTargetOption[]
  projects: WebhookTargetOption[]
}

export function listInboundTargets(sidebar: SidebarData): InboundTargets {
  const chats: WebhookTargetOption[] = []
  const projects: WebhookTargetOption[] = []
  for (const group of allProjectGroups(sidebar)) {
    const projectName = fileNameOfPath(group.localPath)
    projects.push({ value: group.groupKey, label: projectName, hint: group.localPath })
    for (const chat of group.chats) {
      chats.push({ value: chat.chatId, label: `${projectName} / ${chat.title || "Untitled session"}`, hint: group.localPath })
    }
  }
  return { chats, projects }
}

export function describeWebhookTarget(hook: WebhookConfig, targets: InboundTargets): string {
  if (hook.mode === "spawn") {
    const project = targets.projects.find((option) => option.value === hook.projectId)
    return project ? `New session in ${project.label}` : "Project no longer available"
  }
  const chat = targets.chats.find((option) => option.value === hook.chatId)
  return chat ? chat.label : "Session no longer available"
}

export function listInboundModelOptions(catalog: readonly ProviderCatalogEntry[]): SearchableOption[] {
  const options: SearchableOption[] = [
    {
      value: "",
      label: "Default model",
      hint: "The session's own model, or the provider default for a new session",
    },
  ]
  for (const entry of catalog) {
    for (const model of entry.models) {
      options.push({
        value: encodeInboundModelChoice(entry.id, model.id),
        label: model.label,
        hint: model.id,
        group: entry.label,
      })
    }
  }
  return options
}

export function describeWebhookModel(
  hook: Pick<WebhookConfig, "provider" | "model">,
  catalog: readonly ProviderCatalogEntry[],
): string | null {
  if (!hook.provider || !hook.model) return null
  const entry = catalog.find((candidate) => candidate.id === hook.provider)
  return entry?.models.find((option) => option.id === hook.model)?.label ?? hook.model
}
