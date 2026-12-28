import { DEFAULT_KEYBINDINGS, KEYBINDING_DEFINITIONS, defaultKeybindingsFor, isKeybindingAction, type KeybindingsSnapshot } from "#shared/types.ts"

export function formatKeybindingInput(bindings: string[] | undefined) {
  return (bindings ?? []).join(", ")
}

const PRESSABLE_KEY = /^(?:[^\s+]|[a-z][a-z0-9]*)$/

function isModifierOnlyAction(id: string): boolean {
  return isKeybindingAction(id) && KEYBINDING_DEFINITIONS[id].modifierOnly === true
}

function isPressableBinding(binding: string, id: string): boolean {
  const { modifiers, keys } = readBinding(binding)
  const [key] = keys
  if (key === undefined) return isModifierOnlyAction(id) && (modifiers.ctrl || modifiers.meta || modifiers.alt || modifiers.shift)
  return keys.length === 1 && PRESSABLE_KEY.test(key)
}

export function parseKeybindingInput(value: string, id: string) {
  const bindings = value
    .split(",")
    .map((binding) => binding.trim())
    .map((binding) => binding.toLowerCase())
    .filter(Boolean)
  const unpressable = bindings.find((binding) => !isPressableBinding(binding, id))
  if (unpressable !== undefined) {
    throw new Error(`"${unpressable}" is not a shortcut that can be pressed. Join one key to its modifiers with +, like cmd+shift+j.`)
  }
  return bindings
}

const MODIFIER_ORDER = ["ctrl", "meta", "alt", "shift"] as const

type Modifier = (typeof MODIFIER_ORDER)[number]

type ModifierSet = Record<Modifier, boolean>

type ParsedBinding = ModifierSet & { key: string }

const MODIFIER_TOKENS: ReadonlyMap<string, Modifier> = new Map<string, Modifier>([
  ["cmd", "meta"],
  ["meta", "meta"],
  ["ctrl", "ctrl"],
  ["control", "ctrl"],
  ["alt", "alt"],
  ["option", "alt"],
  ["shift", "shift"],
])

function bindingTokens(binding: string): string[] {
  return binding
    .split("+")
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean)
}

function readBinding(binding: string): { modifiers: ModifierSet; keys: string[] } {
  const modifiers: ModifierSet = { ctrl: false, meta: false, alt: false, shift: false }
  const keys: string[] = []
  for (const token of bindingTokens(binding)) {
    const modifier = MODIFIER_TOKENS.get(token)
    if (modifier) modifiers[modifier] = true
    else keys.push(token)
  }
  return { modifiers, keys }
}

function parseModifiers(binding: string): ModifierSet {
  return readBinding(binding).modifiers
}

function parseBinding(binding: string): ParsedBinding | null {
  const { modifiers, keys } = readBinding(binding)
  const [key] = keys
  if (keys.length !== 1 || key === undefined) return null
  return { ...modifiers, key }
}

export function bindingHasModifier(binding: string): boolean {
  const modifiers = parseModifiers(binding)
  return modifiers.ctrl || modifiers.meta || modifiers.alt || modifiers.shift
}

export function bindingHasShift(binding: string): boolean {
  return parseModifiers(binding).shift
}

export function bindingMatchesEvent(binding: string, event: KeyboardEvent) {
  const parsed = parseBinding(binding)
  if (!parsed) return false

  return (
    eventMatchesParsedKey(event, parsed.key) &&
    event.ctrlKey === parsed.ctrl &&
    event.metaKey === parsed.meta &&
    event.altKey === parsed.alt &&
    event.shiftKey === parsed.shift
  )
}

export function findMatchingActionBinding(
  snapshot: KeybindingsSnapshot | null,
  id: string,
  event: KeyboardEvent
) {
  return getBindingsForAction(snapshot, id).find((binding) => bindingMatchesEvent(binding, event)) ?? null
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target instanceof HTMLInputElement && target.type === "checkbox") return false
  return target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT"
}

export type KeyCommandHandler = (event: KeyboardEvent, typing: boolean) => boolean

export type KeyCommandTable = Readonly<Record<string, KeyCommandHandler>>

export function runKeyCommand(table: KeyCommandTable, snapshot: KeybindingsSnapshot | null, event: KeyboardEvent): void {
  const typing = isTypingTarget(event.target)
  for (const [id, handler] of Object.entries(table)) {
    const binding = findMatchingActionBinding(snapshot, id, event)
    if (!binding) continue
    if (typing && !bindingHasModifier(binding)) return
    if (handler(event, typing)) event.preventDefault()
    return
  }
}

export function getBindingsForAction(snapshot: KeybindingsSnapshot | null, id: string): string[] {
  if (snapshot !== null && Object.hasOwn(snapshot.bindings, id)) return snapshot.bindings[id]
  return defaultKeybindingsFor(id)
}

export function getResolvedKeybindings(snapshot: KeybindingsSnapshot | null): KeybindingsSnapshot {
  return {
    bindings: { ...DEFAULT_KEYBINDINGS, ...snapshot?.bindings },
    warning: snapshot?.warning ?? null,
    filePathDisplay: snapshot?.filePathDisplay ?? "",
  }
}

function canonicalBinding(binding: string): string {
  const { modifiers, keys } = readBinding(binding)
  const held = MODIFIER_ORDER.filter((modifier) => modifiers[modifier])
  return [...held, ...keys].join("+")
}

export function findBindingConflicts(bindings: Readonly<Record<string, readonly string[]>>): Map<string, string[]> {
  const owners = new Map<string, Set<string>>()
  for (const [id, list] of Object.entries(bindings)) {
    for (const binding of list) {
      const key = canonicalBinding(binding)
      owners.set(key, (owners.get(key) ?? new Set<string>()).add(id))
    }
  }
  const conflicts = new Map<string, string[]>()
  for (const ids of owners.values()) {
    if (ids.size < 2) continue
    for (const id of ids) {
      const others = [...ids].filter((other) => other !== id && !conflicts.get(id)?.includes(other))
      conflicts.set(id, [...(conflicts.get(id) ?? []), ...others])
    }
  }
  return conflicts
}

type ModifierState = Pick<KeyboardEvent, "metaKey" | "altKey" | "ctrlKey" | "shiftKey">

export function bindingModifiersMatch(binding: string, event: ModifierState): boolean {
  const parsed = parseModifiers(binding)
  return (
    event.metaKey === parsed.meta &&
    event.altKey === parsed.alt &&
    event.ctrlKey === parsed.ctrl &&
    event.shiftKey === parsed.shift
  )
}

export function bindingMatchesEventIgnoringShift(binding: string, event: KeyboardEvent): boolean {
  const parsed = parseBinding(binding)
  if (!parsed) return false

  return (
    eventMatchesParsedKey(event, parsed.key) &&
    event.ctrlKey === parsed.ctrl &&
    event.metaKey === parsed.meta &&
    event.altKey === parsed.alt &&
    (!parsed.shift || event.shiftKey)
  )
}

export function bindingModifiersReleased(binding: string, event: ModifierState): boolean {
  const parsed = parseModifiers(binding)
  const required = [
    [parsed.meta, event.metaKey],
    [parsed.ctrl, event.ctrlKey],
    [parsed.alt, event.altKey],
  ].filter(([needed]) => needed)
  if (required.length === 0) return false
  return required.some(([, isDown]) => !isDown)
}

export function pickPlatformBinding(bindings: readonly string[], isMac: boolean): string | null {
  const usesCmd = (binding: string) => parseModifiers(binding).meta
  return (
    bindings.find((binding) => usesCmd(binding) === isMac) ??
    (isMac ? bindings[0] : undefined) ??
    null
  )
}

const MAC_GLYPHS = { meta: "⌘", ctrl: "⌃", alt: "⌥", shift: "⇧" } as const
const PC_GLYPHS = { meta: "Win", ctrl: "Ctrl", alt: "Alt", shift: "Shift" } as const
const KEY_GLYPHS: Readonly<Record<string, string>> = {
  arrowleft: "←",
  arrowright: "→",
  arrowup: "↑",
  arrowdown: "↓",
  enter: "↵",
  escape: "Esc",
  tab: "Tab",
}

export function formatBindingKeys(binding: string, isMac: boolean): string[] {
  const glyphs = isMac ? MAC_GLYPHS : PC_GLYPHS
  return bindingTokens(binding).map((token) => {
    const modifier = MODIFIER_TOKENS.get(token)
    if (modifier) return glyphs[modifier]
    return KEY_GLYPHS[token] ?? (token.length === 1 ? token.toUpperCase() : token)
  })
}

function eventMatchesParsedKey(event: KeyboardEvent, key: string) {
  if (event.key.toLowerCase() === key) {
    return true
  }

  const expectedCode = keyToCode(key)
  if (!expectedCode) {
    return false
  }

  return event.code === expectedCode
}

function keyToCode(key: string) {
  if (key.length === 1 && key >= "a" && key <= "z") {
    return `Key${key.toUpperCase()}`
  }
  if (key.length === 1 && key >= "0" && key <= "9") {
    return `Digit${key}`
  }

  switch (key) {
    case "/":
      return "Slash"
    case "`":
      return "Backquote"
    default:
      return null
  }
}
