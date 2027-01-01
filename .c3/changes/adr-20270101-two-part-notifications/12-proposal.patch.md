---
target: c3-244
scope: block
base: c3-244#n16699@v1:sha256:7f0069c907d6b343fadac4f06b381158ff0b42ef712ab721e7f2090f58c84391
---
| Inbox proposal kind | OUT | notifyInboxProposal sends kind inbox\_proposal when a proposal becomes an open approval card, with threadId, proposalId and a body of Agent wants to reply and the sender, or the proposal text cut to 140 characters when pushPreview is on; actions holds one Send action only when the source autonomy has sendFromNotification true; deduped on inbox-proposal:proposalId | Never carries a token or a password; a scheduled auto-send, a paused thread and a restart raise none; skipped when the source handler disabled push | src/server/push/push-manager.ts |
