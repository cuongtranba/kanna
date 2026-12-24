import { createRoot } from "react-dom/client"
import { DEFAULT_RETENTION_CAP } from "#client/components/panes/paneRetention.ts"
import { useLiveBlockStore } from "#client/stores/liveBlockStore.ts"
import { LIVE_BLOCK_SEND_INTERVAL_MS } from "#server/live-block-throttle.ts"
import { boundLiveText } from "#shared/live-block.ts"
import { createReplay } from "#e2e/research/gpu-rendering/core/replay.ts"
import { streamMarkdown, transcriptMessages, type StreamKind } from "#e2e/research/gpu-rendering/core/workload.ts"
import { ChatLab, useChatLab } from "#e2e/research/gpu-rendering/lab/chat/ChatLab.tsx"
import { disposeHighlighter, startHighlighterWith } from "#e2e/research/gpu-rendering/lab/chat/LabHighlightedCode.tsx"
import { activateChatVariant, isChatVariantName } from "#e2e/research/gpu-rendering/lab/chat/variant.ts"
import type { Recorder } from "#e2e/research/gpu-rendering/lab/recorder.ts"

const MESSAGE_CHARS: Record<StreamKind, number> = { prose: 1_500, code: 6_000, mixed: 3_000 }

export interface Anchor {
  rowId: string
  offsetPx: number
}

export interface StreamOptions {
  kind: StreamKind
  tokensPerSecond: number
  lanes?: number
}

export async function mount(root: HTMLElement, params: URLSearchParams, recorder: Recorder, startWorker?: () => Worker) {
  const count = (name: string, fallback: number) => Number(params.get(name) ?? fallback)
  const name = params.get("variant") ?? "baseline"
  if (!isChatVariantName(name)) throw new Error(`no chat variant ${name}`)
  const { css } = activateChatVariant(name)
  startHighlighterWith(startWorker)
  const seed = count("seed", 1)
  const active = count("active", 1)
  const chatIds = Array.from({ length: active + count("background", 0) }, (_, index) => `chat-${index}`)
  const shown = chatIds.slice(0, active)

  useChatLab.setState({
    chats: Object.fromEntries(chatIds.map((chatId, index) => [chatId, transcriptMessages(count("messages", 200), seed + index)])),
    shown,
    mounted: chatIds.slice(0, active + DEFAULT_RETENTION_CAP),
  })
  const reactRoot = createRoot(root)
  reactRoot.render(<ChatLab css={css} />)

  const scroller = (chatId = useChatLab.getState().shown[0]) => {
    const element = document.querySelector(`[data-lab-chat="${chatId}"] [data-transcript-scroller]`)
    if (!(element instanceof HTMLElement)) throw new Error(`no scroller for ${chatId}`)
    return element
  }
  const append = (chatId: string, message: ReturnType<typeof transcriptMessages>[number]) =>
    useChatLab.setState(({ chats }) => ({ chats: { ...chats, [chatId]: [...(chats[chatId] ?? []), message] } }))

  let stopStreams: (() => void) | null = null
  let settled = 0

  function startStream(chatId: string, lane: number, { kind, tokensPerSecond }: StreamOptions): () => void {
    let turn = 0
    let replay = createReplay(streamMarkdown(kind, MESSAGE_CHARS[kind], seed + lane * 1_000), tokensPerSecond)
    let startedAt = performance.now()
    const send = () => {
      const elapsed = performance.now() - startedAt
      const text = replay.textAt(elapsed)
      if (elapsed < replay.durationMs) {
        if (text !== "") useLiveBlockStore.getState().setLiveBlock(chatId, { kind: "text", text: boundLiveText(text) })
        return
      }
      append(chatId, { id: `live-${lane}-${turn}`, kind: "assistant_text", text, timestamp: new Date(0).toISOString() })
      useLiveBlockStore.getState().setLiveBlock(chatId, null)
      settled += 1
      turn += 1
      replay = createReplay(streamMarkdown(kind, MESSAGE_CHARS[kind], seed + lane * 1_000 + turn), tokensPerSecond)
      startedAt = performance.now()
    }
    let interval = 0
    const offset = window.setTimeout(() => { interval = window.setInterval(send, LIVE_BLOCK_SEND_INTERVAL_MS) }, (lane * LIVE_BLOCK_SEND_INTERVAL_MS) / chatIds.length)
    return () => {
      clearTimeout(offset)
      clearInterval(interval)
      useLiveBlockStore.getState().setLiveBlock(chatId, null)
    }
  }

  return {
    recorder,
    shown: () => useChatLab.getState().shown,
    settled: () => settled,
    streamed(chatId: string): number {
      const block = useLiveBlockStore.getState().byChat[chatId]
      return block?.kind === "text" ? block.text.length : 0
    },
    stream(options: StreamOptions) {
      useChatLab.setState({ streaming: true })
      const stops = chatIds.slice(0, options.lanes).map((chatId, lane) => startStream(chatId, lane, options))
      stopStreams = () => stops.forEach((stop) => stop())
    },
    stop() {
      stopStreams?.()
      useChatLab.setState({ streaming: false })
    },
    dispose() {
      stopStreams?.()
      reactRoot.unmount()
      disposeHighlighter()
      useChatLab.setState({ chats: {}, shown: [], mounted: [], streaming: false })
    },
    show(chatId: string) {
      useChatLab.setState(({ mounted }) => ({ shown: [chatId], mounted: mounted.includes(chatId) ? mounted : [...mounted, chatId] }))
    },
    prepend(size: number) {
      const chatId = useChatLab.getState().shown[0] ?? ""
      useChatLab.setState(({ chats }) => {
        const page = chats[chatId] ?? []
        const first = Number(page[0]?.id.slice(1) ?? 0)
        return { chats: { ...chats, [chatId]: [...transcriptMessages(size, seed, first - size), ...page] } }
      })
    },
    append(size: number) {
      const chatId = useChatLab.getState().shown[0] ?? ""
      for (const message of transcriptMessages(size, seed, 1_000_000 + settled)) append(chatId, message)
      settled += size
    },
    scrollState() {
      const element = scroller()
      return { top: element.scrollTop, height: element.scrollHeight, client: element.clientHeight }
    },
    scrollTo(top: number) {
      scroller().scrollTop = top
    },
    async sweep(pxPerSecond: number, durationMs: number) {
      const element = scroller()
      const from = element.scrollTop
      const startedAt = performance.now()
      for (let elapsed = 0; elapsed < durationMs; elapsed = performance.now() - startedAt) {
        element.scrollTop = from + (pxPerSecond * elapsed) / 1_000
        await new Promise(requestAnimationFrame)
      }
    },
    anchor(): Anchor {
      const element = scroller()
      const box = element.getBoundingClientRect()
      const row = document.elementFromPoint(box.left + box.width / 2, box.top + box.height * 0.4)?.closest("[data-transcript-row-id]")
      if (!row) throw new Error("no row under the reading point")
      return { rowId: row.getAttribute("data-transcript-row-id") ?? "", offsetPx: row.getBoundingClientRect().top - box.top }
    },
    offsetOf(rowId: string): number | null {
      const row = scroller().querySelector(`[data-transcript-row-id="${rowId}"]`)
      return row ? row.getBoundingClientRect().top - scroller().getBoundingClientRect().top : null
    },
  }
}

export type ChatLabHandle = Awaited<ReturnType<typeof mount>>