import { createInterface } from "node:readline"
import { safeJsonParse, type JsonValue } from "#shared/json.ts"
import { isJsonRpcResponse, type InitializeParams } from "#server/codex-app-server-protocol.ts"
import type { StdioProcess } from "#server/stdio-process.ts"

const ONE_SHOT_CLIENT: InitializeParams = {
  clientInfo: { name: "kanna_one_shot", title: "Kanna", version: "0.1.0" },
  capabilities: { experimentalApi: true },
}

interface Waiter {
  resolve: (value: JsonValue) => void
  reject: (error: Error) => void
}

export class CodexOneShotRpc {
  private readonly waiters = new Map<number, Waiter>()
  private nextId = 0
  private failure: Error | null = null

  constructor(private readonly child: StdioProcess) {
    createInterface({ input: child.stdout }).on("line", (line) => this.receive(safeJsonParse(line)))
    child.on("error", (error) => this.fail(error))
    child.on("close", (code) => this.fail(new Error(`Codex app-server exited with code ${code ?? 1}`)))
  }

  async handshake(): Promise<void> {
    await this.request("initialize", { ...ONE_SHOT_CLIENT })
    this.write({ method: "initialized" })
  }

  request(method: string, params: JsonValue): Promise<JsonValue> {
    if (this.failure) return Promise.reject(this.failure)
    const id = ++this.nextId
    const result = new Promise<JsonValue>((resolve, reject) => this.waiters.set(id, { resolve, reject }))
    this.write({ id, method, params })
    return result
  }

  close() {
    this.fail(new Error("Codex app-server request closed"))
    this.child.kill("SIGKILL")
  }

  private write(message: JsonValue) {
    this.child.stdin.write(`${JSON.stringify(message)}\n`)
  }

  private receive(message: JsonValue | null) {
    if (message === null || !isJsonRpcResponse(message) || typeof message.id !== "number") return
    const waiter = this.waiters.get(message.id)
    if (!waiter) return
    this.waiters.delete(message.id)
    if (message.error) waiter.reject(new Error(message.error.message ?? "Codex app-server request failed"))
    else waiter.resolve(message.result ?? null)
  }

  private fail(error: Error) {
    this.failure ??= error
    for (const waiter of this.waiters.values()) waiter.reject(error)
    this.waiters.clear()
  }
}
