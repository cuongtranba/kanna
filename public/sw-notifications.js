const KANNA_APPROVE_ENDPOINT = "/api/inbox/proposals/approve"

function kannaSafeUrl(value) {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/"
}

function kannaNotificationTitle(payload) {
  return payload.title || `Kanna • ${payload.projectTitle || "Project"}`
}

function kannaNotificationOptions(payload) {
  const canApprove = typeof payload.threadId === "string" && typeof payload.proposalId === "string"
  const actions = canApprove && Array.isArray(payload.actions)
    ? payload.actions.filter((entry) => entry && entry.action === "send").map((entry) => ({ action: "send", title: String(entry.title || "Send") }))
    : []
  return {
    body: payload.body || payload.chatTitle || "(untitled)",
    tag: payload.tag || payload.threadId || payload.chatId,
    renotify: true,
    ...(actions.length > 0 ? { actions } : {}),
    data: {
      chatUrl: kannaSafeUrl(payload.chatUrl),
      ts: payload.ts,
      ...(canApprove ? { approve: { threadId: payload.threadId, proposalId: payload.proposalId } } : {}),
    },
  }
}

function kannaNotificationPlan(data, action) {
  const openUrl = kannaSafeUrl(data && data.chatUrl)
  const approve = data && data.approve
  if (action === "send" && approve && typeof approve.threadId === "string" && typeof approve.proposalId === "string") {
    return {
      kind: "approve",
      endpoint: KANNA_APPROVE_ENDPOINT,
      body: { threadId: approve.threadId, proposalId: approve.proposalId },
      fallbackUrl: openUrl,
    }
  }
  return { kind: "open", url: openUrl }
}
