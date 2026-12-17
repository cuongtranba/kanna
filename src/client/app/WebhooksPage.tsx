import { useCallback, useMemo } from "react"
import { Plus } from "lucide-react"
import type { WebhookInput } from "../../shared/webhooks/types"
import { domAdapter } from "../adapters/dom.adapter"
import { Button } from "../components/ui/button"
import { listInboundTargets } from "../lib/webhookTargets"
import { useKannaStateStore } from "../stores/kannaStateStore"
import { useWebhooksStore } from "../stores/webhooksStore"
import { useOptionalKannaSocket } from "./KannaSocketProvider"
import { useProviderCatalog } from "./useProviderCatalog"
import { WebhookCreateDialog } from "./WebhookCreateDialog"
import { WebhookRow } from "./WebhookRow"
import { WebhookSecretDialog } from "./WebhookSecretDialog"
import { revealCreatedWebhookSecret } from "./webhookCommands"
import { sendCommandWithFeedback } from "../lib/commandFeedback"
import { WorkspaceNavigation, type WorkspaceCrumb, type WorkspaceNavigate } from "../components/workspace/WorkspaceHeader"
import { PAGE_BOX_CLASS, PAGE_PRIMARY_ACTION_CLASS, PageTitleRow, automationsCrumb } from "./PageHeader"
import { EMPTY_NOTE } from "./projects/directoryRows"
import { WorkspacePageFrame } from "./WorkspacePageFrame"

function webhookCrumbs(navigate: WorkspaceNavigate): readonly WorkspaceCrumb[] {
  return [automationsCrumb(navigate), { label: "Webhooks" }]
}

export function WebhooksPage() {
  const socket = useOptionalKannaSocket()
  const hooks = useWebhooksStore((state) => state.hooks)
  const openCreate = useWebhooksStore((state) => state.openCreate)
  const sidebarData = useKannaStateStore((state) => state.sidebarData)
  const targets = useMemo(() => listInboundTargets(sidebarData), [sidebarData])
  const catalog = useProviderCatalog()
  const origin = domAdapter.getOrigin()

  const handleCreate = useCallback(
    async (input: WebhookInput) => {
      const created = await sendCommandWithFeedback(socket, { type: "webhooks.create", input })
      useWebhooksStore.getState().revealSecret(revealCreatedWebhookSecret(created))
    },
    [socket],
  )

  return (
    <WorkspaceNavigation>
      {(navigate) => (
        <WorkspacePageFrame crumbs={webhookCrumbs(navigate)}>
          <PageTitleRow
            title="Webhooks"
            meta={hooks.length}
            actions={
              <Button size="none" onClick={openCreate} className={PAGE_PRIMARY_ACTION_CLASS}>
                <Plus aria-hidden strokeWidth={1.7} className="size-[18px]" />
                New webhook
              </Button>
            }
            subtitle="An outside system POSTs to a webhook url with its secret. Kanna leaves a card in a chat, queues a prompt in a chat, or starts a new chat. Webhook urls are reachable wherever Kanna is reachable."
          />
          {hooks.length === 0 ? (
            <p className={EMPTY_NOTE}>No webhooks yet. Create one to get a url.</p>
          ) : (
            <div className={PAGE_BOX_CLASS}>
              {hooks.map((hook, index) => (
                <WebhookRow key={hook.id} hook={hook} targets={targets} catalog={catalog} origin={origin} divider={index < hooks.length - 1} />
              ))}
            </div>
          )}
          <WebhookCreateDialog sidebarData={sidebarData} onCreate={handleCreate} />
          <WebhookSecretDialog origin={origin} />
        </WorkspacePageFrame>
      )}
    </WorkspaceNavigation>
  )
}
