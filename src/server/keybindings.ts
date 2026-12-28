import { homedir } from "node:os"
import { getKeybindingsFilePath, LOG_PREFIX } from "#shared/branding.ts"
import { log } from "#shared/log.ts"
import { isJsonObject, type JsonValue } from "#shared/json.ts"
import { DEFAULT_KEYBINDINGS, KEYBINDING_ACTIONS, defaultKeybindingsFor, isKeybindingAction, type KeybindingsSnapshot } from "#shared/types.ts"
import { shortenHomePath } from "#shared/home-path.ts"
import { readJsonSettingsFile, writeJsonSettingsFile } from "#server/json-settings-file.adapter.ts"
import { ensureKeybindingsFile, watchKeybindingsDirectory, type KeybindingsWatcher } from "#server/keybindings-store.adapter.ts"

export class KeybindingsManager {
  readonly filePath: string
  private watcher: KeybindingsWatcher | null = null
  private snapshot: KeybindingsSnapshot
  private readonly listeners = new Set<(snapshot: KeybindingsSnapshot) => void>()

  constructor(filePath = getKeybindingsFilePath(homedir())) {
    this.filePath = filePath
    this.snapshot = createDefaultSnapshot(this.filePath)
  }

  async initialize() {
    await ensureKeybindingsFile(this.filePath, `${JSON.stringify(DEFAULT_KEYBINDINGS, null, 2)}\n`)
    await this.reload()
    this.startWatching()
  }

  dispose() {
    this.watcher?.close()
    this.watcher = null
    this.listeners.clear()
  }

  getSnapshot() {
    return this.snapshot
  }

  onChange(listener: (snapshot: KeybindingsSnapshot) => void) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async reload() {
    const nextSnapshot = await readKeybindingsSnapshot(this.filePath)
    this.setSnapshot(nextSnapshot)
  }

  async write(bindings: Readonly<Record<string, string[]>>) {
    const nextSnapshot = normalizeKeybindings(bindings, this.filePath)
    await writeJsonSettingsFile(this.filePath, nextSnapshot.bindings)
    this.setSnapshot(nextSnapshot)
    return nextSnapshot
  }

  private setSnapshot(snapshot: KeybindingsSnapshot) {
    this.snapshot = snapshot
    for (const listener of this.listeners) {
      listener(snapshot)
    }
  }

  private startWatching() {
    this.watcher?.close()
    const next = watchKeybindingsDirectory(this.filePath, () => {
      void this.reload().catch((error) => {
        log.warn(`${LOG_PREFIX} Failed to reload keybindings:`, String(error))
      })
    })
    if (!next) {
      log.warn(`${LOG_PREFIX} Failed to watch keybindings file`)
    }
    this.watcher = next
  }
}

export function readKeybindingsSnapshot(filePath: string): Promise<KeybindingsSnapshot> {
  return readJsonSettingsFile(filePath, {
    label: "Keybindings",
    defaults: (warning) => createDefaultSnapshot(filePath, warning),
    normalize: (value) => normalizeKeybindings(value, filePath),
  })
}

function shortcutStrings(rawValue: JsonValue[]): string[] {
  return rawValue
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .map((entry) => entry.toLowerCase())
    .filter(Boolean)
}

export function normalizeKeybindings(value: JsonValue | undefined, filePath = getKeybindingsFilePath(homedir())): KeybindingsSnapshot {
  const warnings: string[] = []
  const source = value !== undefined && isJsonObject(value) ? value : null

  if (!source) {
    return createDefaultSnapshot(filePath, "Keybindings file must contain a JSON object. Using defaults.")
  }

  const bindings = defaultBindings()
  for (const [id, rawValue] of Object.entries(source)) {
    if (!Array.isArray(rawValue)) {
      warnings.push(`${id} must be an array of shortcut strings`)
      continue
    }
    const normalized = shortcutStrings(rawValue)
    if (normalized.length === 0 && rawValue.length > 0) {
      warnings.push(`${id} did not contain any valid shortcut strings`)
      continue
    }
    if (normalized.length === 0 && !isKeybindingAction(id)) continue
    bindings[id] = normalized
  }
  return {
    bindings,
    warning: warnings.length > 0 ? `Some keybindings were reset to defaults: ${warnings.join("; ")}` : null,
    filePathDisplay: shortenHomePath(filePath, homedir()),
  }
}

function defaultBindings(): Record<string, string[]> {
  return Object.fromEntries(KEYBINDING_ACTIONS.map((action) => [action, defaultKeybindingsFor(action)]))
}

function createDefaultSnapshot(filePath: string, warning: string | null = null): KeybindingsSnapshot {
  return {
    bindings: defaultBindings(),
    warning,
    filePathDisplay: shortenHomePath(filePath, homedir()),
  }
}
