import { useCallback, useMemo } from "react"
import { Plus } from "lucide-react"
import type { WebhookInput } from "#shared/webhooks/types.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { Button } from "#client/components/ui/button.tsx"
import { listInboundTargets } from "#client/lib/webhookTargets.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { useWebhooksStore } from "#client/stores/webhooksStore.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"
import { useProviderCatalog } from "#client/app/useProviderCatalog.ts"
import { WebhookCreateDialog } from "#client/app/WebhookCreateDialog.tsx"
import { WebhookRow } from "#client/app/WebhookRow.tsx"
import { WebhookSecretDialog } from "#client/app/WebhookSecretDialog.tsx"
import { revealCreatedWebhookSecret } from "#client/app/webhookCommands.ts"
import { sendCommandWithFeedback } from "#client/lib/commandFeedback.ts"
import { WorkspaceNavigation, type WorkspaceCrumb, type WorkspaceNavigate } from "#client/components/workspace/WorkspaceHeader.tsx"
import { PAGE_BOX_CLASS, PAGE_PRIMARY_ACTION_CLASS, PageTitleRow, automationsCrumb } from "#client/app/PageHeader.tsx"
import { EMPTY_NOTE } from "#client/app/projects/directoryRows.tsx"
import { WorkspacePageFrame } from "#client/app/WorkspacePageFrame.tsx"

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
            subtitle="An outside system POSTs to a webhook url with its secret. Kanna leaves a card in a session, queues a prompt in a session, or starts a new session. Webhook urls are reachable wherever Kanna is reachable."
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
