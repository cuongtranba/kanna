import { expect, test } from "vite-plus/test"
import type { SidebarData } from "#shared/types.ts"
import { describeWebhookTarget, listInboundTargets } from "#client/lib/webhookTargets.ts"

const SIDEBAR: SidebarData = {
  starredProjectGroups: [],
  stacks: [],
  projectGroups: [
    {
      groupKey: "project-1",
      localPath: "/work/kanna",
      defaultCollapsed: false,
      previewChats: [],
      olderChats: [],
      chats: [
        {
          _id: "c1",
          _creationTime: 1,
          chatId: "chat-1",
          title: "Fix CI",
          status: "idle",
          unread: false,
          localPath: "/work/kanna",
          provider: null,
          activity: { agents: 0, workflow: null, loop: null, backgroundTasks: 0, cron: null, awaitingAnswer: false, lastRunFailure: null },
        },
      ],
    },
  ],
}

test("a target is described by its project and chat names, and a vanished one says so", () => {
  const targets = listInboundTargets(SIDEBAR)
  const base = { id: "h", name: "n", enabled: true, kind: "generic" as const, template: "t", createdAt: 1, updatedAt: 1 }
  expect(describeWebhookTarget({ ...base, mode: "inline", chatId: "chat-1" }, targets)).toBe("kanna / Fix CI")
  expect(describeWebhookTarget({ ...base, mode: "spawn", projectId: "project-1" }, targets)).toBe("New chat in kanna")
  expect(describeWebhookTarget({ ...base, mode: "notify", chatId: "gone" }, targets)).toBe("Chat no longer available")
})

test("projects and chats carry the project path as a searchable hint", () => {
  const targets = listInboundTargets(SIDEBAR)
  expect(targets.projects[0].hint).toBe("/work/kanna")
  expect(targets.chats[0].hint).toBe("/work/kanna")
})
