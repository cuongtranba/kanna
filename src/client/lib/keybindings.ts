import { DEFAULT_KEYBINDINGS, type KeybindingAction, type KeybindingsSnapshot } from "../../shared/types"

export const KEYBINDING_ACTION_LABELS: Record<KeybindingAction, string> = {
  toggleEmbeddedTerminal: "Toggle Embedded Terminal",
  toggleRightSidebar: "Toggle Right Sidebar",
  openInFinder: "Open In Finder",
  openInEditor: "Open In Editor",
  addSplitTerminal: "Add Split Terminal",
  jumpToSidebarChat: "Jump To Sidebar Chat",
  openProjectSwitcher: "Open Project Switcher",
  openTabSwitcher: "Switch To Recent Tab",
  jumpToPaneTab: "Jump To Tab By Number",
  createChatInCurrentProject: "New Chat In Current Project",
  openAddProject: "Open Add Project",
  newStack: "New Stack",
  newStackChat: "New Stack Chat",
  jumpToStacks: "Jump To Stacks",
  focusPaneLeft: "Focus Pane Left",
  focusPaneRight: "Focus Pane Right",
  focusPaneUp: "Focus Pane Up",
  focusPaneDown: "Focus Pane Down",
  splitPaneRight: "Split Pane Right",
  splitPaneDown: "Split Pane Down",
  closePaneTab: "Close Tab",
  nextPaneTab: "Next Tab",
  previousPaneTab: "Previous Tab",
  resizePaneLeft: "Resize Pane Left",
  resizePaneRight: "Resize Pane Right",
  resizePaneUp: "Resize Pane Up",
  resizePaneDown: "Resize Pane Down",
  inboxNextThread: "Inbox: Next Thread",
  inboxPrevThread: "Inbox: Previous Thread",
  inboxFocusComposer: "Inbox: Reply To Thread",
  inboxArchiveThread: "Inbox: Archive Thread",
  inboxToggleUnread: "Inbox: Mark Read Or Unread",
  inboxToggleSelect: "Inbox: Select Thread",
  inboxSnoozeThread: "Inbox: Snooze Thread",
  inboxApproveProposal: "Inbox: Send Agent Proposal",
  inboxCloseThread: "Inbox: Close Thread",
  inboxFocusSearch: "Inbox: Search",
  inboxShowShortcuts: "Inbox: Show Shortcuts",
}

export function formatKeybindingInput(bindings: string[] | undefined) {
  return (bindings ?? []).join(", ")
}

const PRESSABLE_KEY = /^(?:[^\s+]|[a-z][a-z0-9]*)$/

const DIGIT_PREFIX_ACTIONS: ReadonlySet<KeybindingAction> = new Set<KeybindingAction>(["jumpToSidebarChat", "jumpToPaneTab"])

function isPressableBinding(binding: string, action: KeybindingAction): boolean {
  const { modifiers, keys } = readBinding(binding)
  const [key] = keys
  if (key === undefined) return DIGIT_PREFIX_ACTIONS.has(action) && (modifiers.ctrl || modifiers.meta || modifiers.alt || modifiers.shift)
  return keys.length === 1 && key.split(/\s+/).every((step) => PRESSABLE_KEY.test(step))
}

export function parseKeybindingInput(value: string, action: KeybindingAction) {
  const bindings = value
    .split(",")
    .map((binding) => binding.trim())
    .map((binding) => binding.toLowerCase())
    .filter(Boolean)
  const unpressable = bindings.find((binding) => !isPressableBinding(binding, action))
  if (unpressable !== undefined) {
    throw new Error(`"${unpressable}" is not a shortcut that can be pressed. Join one key to its modifiers with +, like cmd+shift+j.`)
  }
  return bindings
}

type Modifier = "ctrl" | "meta" | "alt" | "shift"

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

export function actionMatchesEvent(
  snapshot: KeybindingsSnapshot | null,
  action: KeybindingAction,
  event: KeyboardEvent
) {
  const bindings = getBindingsForAction(snapshot, action)
  return bindings.some((binding) => bindingMatchesEvent(binding, event))
}

export function findMatchingActionBinding(
  snapshot: KeybindingsSnapshot | null,
  action: KeybindingAction,
  event: KeyboardEvent
) {
  return getBindingsForAction(snapshot, action).find((binding) => bindingMatchesEvent(binding, event)) ?? null
}

export function resolveBoundCommand<Command>(
  table: ReadonlyArray<readonly [KeybindingAction, Command]>,
  snapshot: KeybindingsSnapshot | null,
  event: KeyboardEvent,
  typing: boolean,
): Command | null {
  for (const [action, command] of table) {
    const binding = findMatchingActionBinding(snapshot, action, event)
    if (!binding) continue
    if (typing && !bindingHasModifier(binding)) return null
    return command
  }
  return null
}

export const KEY_SEQUENCE_WINDOW_MS = 1000

const MODIFIER_KEY_NAMES: ReadonlySet<string> = new Set(["shift", "control", "alt", "meta"])

export interface KeySequenceProgress {
  candidates: readonly string[]
  matchedSteps: number
  atMs: number
}

export interface KeySequenceStep {
  progress: KeySequenceProgress | null
  completed: boolean
}

const NO_SEQUENCE: KeySequenceStep = { progress: null, completed: false }

function bindingSteps(binding: string): string[] {
  return binding.trim().split(/\s+/).filter(Boolean)
}

function advanceCandidates(candidates: readonly string[], matchedSteps: number, event: KeyboardEvent): KeySequenceStep | null {
  const advanced = candidates.filter((binding) => {
    const step = bindingSteps(binding)[matchedSteps]
    return step !== undefined && bindingMatchesEvent(step, event)
  })
  if (advanced.length === 0) return null
  const stepsDone = matchedSteps + 1
  if (advanced.some((binding) => bindingSteps(binding).length === stepsDone)) return { progress: null, completed: true }
  return { progress: { candidates: advanced, matchedSteps: stepsDone, atMs: event.timeStamp }, completed: false }
}

export function advanceKeySequence(bindings: readonly string[], progress: KeySequenceProgress | null, event: KeyboardEvent): KeySequenceStep {
  if (MODIFIER_KEY_NAMES.has(event.key.toLowerCase())) return { progress, completed: false }
  const continued = progress !== null && event.timeStamp - progress.atMs <= KEY_SEQUENCE_WINDOW_MS
    ? advanceCandidates(progress.candidates, progress.matchedSteps, event)
    : null
  return continued ?? advanceCandidates(bindings, 0, event) ?? NO_SEQUENCE
}

export function getBindingsForAction(
  snapshot: KeybindingsSnapshot | null,
  action: KeybindingAction
) {
  return snapshot?.bindings[action] ?? DEFAULT_KEYBINDINGS[action]
}

function isKeybindingAction(key: string): key is KeybindingAction {
  return Object.hasOwn(DEFAULT_KEYBINDINGS, key)
}

function keybindingActionKeys(): KeybindingAction[] {
  return Object.keys(DEFAULT_KEYBINDINGS).filter(isKeybindingAction)
}

export function getResolvedKeybindings(snapshot: KeybindingsSnapshot | null): KeybindingsSnapshot {
  const bindings: Record<KeybindingAction, string[]> = { ...DEFAULT_KEYBINDINGS }
  for (const action of keybindingActionKeys()) {
    bindings[action] = snapshot?.bindings[action] ?? DEFAULT_KEYBINDINGS[action]
  }
  return {
    bindings,
    warning: snapshot?.warning ?? null,
    filePathDisplay: snapshot?.filePathDisplay ?? "",
  }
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
