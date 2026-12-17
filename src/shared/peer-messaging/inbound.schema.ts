import { z } from "zod"
import { PEER_INBOUND_MODES } from "#shared/peer-messaging/inbound.ts"

export const peerInboundModeSchema = z.enum(PEER_INBOUND_MODES)
