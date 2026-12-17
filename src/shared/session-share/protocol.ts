import type { ShareClientCommand } from "#shared/commands/index.ts"
import type { MintResponse, ShareError, ShareSummary } from "#shared/session-share/types.ts"

export const SHARE_CMD_MINT = "share.mint" as const
export const SHARE_CMD_REVOKE = "share.revoke" as const
export const SHARE_CMD_LIST = "share.list" as const

export type { ShareClientCommand }

export type ShareCommandResult =
  | { ok: true; kind: "mint"; data: MintResponse }
  | { ok: true; kind: "revoke"; data: { tokenId: string } }
  | { ok: true; kind: "list"; data: { shares: ShareSummary[] } }
  | { ok: false; error: ShareError }
