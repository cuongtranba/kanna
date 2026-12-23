import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "#client/components/ui/dialog.tsx"
import { Input } from "#client/components/ui/input.tsx"

interface ConfirmDialogOptions {
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  confirmVariant?: "default" | "destructive" | "secondary"
  signal?: AbortSignal
}

interface PromptDialogOptions {
  title: string
  description?: string
  placeholder?: string
  initialValue?: string
  confirmLabel?: string
  cancelLabel?: string
  signal?: AbortSignal
}

interface AlertDialogOptions {
  title: string
  description?: string
  closeLabel?: string
}

interface AppDialogContextValue {
  confirm: (options: ConfirmDialogOptions) => Promise<boolean>
  prompt: (options: PromptDialogOptions) => Promise<string | null>
  alert: (options: AlertDialogOptions) => Promise<void>
}

type DialogState =
  | {
      kind: "confirm"
      options: ConfirmDialogOptions
      resolve: (value: boolean) => void
    }
  | {
      kind: "prompt"
      options: PromptDialogOptions
      resolve: (value: string | null) => void
    }
  | {
      kind: "alert"
      options: AlertDialogOptions
      resolve: () => void
    }

function resolveAsCancelled(entry: DialogState) {
  if (entry.kind === "confirm") entry.resolve(false)
  else if (entry.kind === "prompt") entry.resolve(null)
  else entry.resolve()
}

const AppDialogContext = createContext<AppDialogContextValue | null>(null)

interface AppDialogProviderPorts {
  timer?: TimerPort
}

export function AppDialogProvider({
  children,
  ports = {},
}: {
  children: ReactNode
  ports?: AppDialogProviderPorts
}) {
  const timer = ports.timer ?? timerAdapter
  const [dialogState, setDialogState] = useState<DialogState | null>(null)
  const [inputValue, setInputValue] = useState("")
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (dialogState?.kind !== "prompt") return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInputValue(dialogState.options.initialValue ?? "")
    timer.setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 0)
  }, [dialogState, timer])

  const closeDialog = useCallback(() => {
    setDialogState(null)
    setInputValue("")
  }, [])

  const resolveCancel = useCallback(() => {
    if (!dialogState) return
    if (dialogState.kind === "confirm") {
      dialogState.resolve(false)
    } else if (dialogState.kind === "prompt") {
      dialogState.resolve(null)
    } else {
      dialogState.resolve()
    }
    closeDialog()
  }, [closeDialog, dialogState])

  const resolveConfirm = useCallback(() => {
    if (!dialogState) return
    if (dialogState.kind === "confirm") {
      dialogState.resolve(true)
    } else if (dialogState.kind === "prompt") {
      dialogState.resolve(inputValue.trim() || null)
    } else {
      dialogState.resolve()
    }
    closeDialog()
  }, [closeDialog, dialogState, inputValue])

  const open = useCallback((entry: DialogState, signal: AbortSignal | undefined) => {
    if (signal?.aborted) {
      resolveAsCancelled(entry)
      return
    }
    signal?.addEventListener("abort", () => {
      resolveAsCancelled(entry)
      setDialogState((current) => (current === entry ? null : current))
    }, { once: true })
    setDialogState(entry)
  }, [])

  const confirm = useCallback((options: ConfirmDialogOptions) => {
    return new Promise<boolean>((resolve) => {
      open({ kind: "confirm", options, resolve }, options.signal)
    })
  }, [open])

  const prompt = useCallback((options: PromptDialogOptions) => {
    return new Promise<string | null>((resolve) => {
      open({ kind: "prompt", options, resolve }, options.signal)
    })
  }, [open])

  const alert = useCallback((options: AlertDialogOptions) => {
    return new Promise<void>((resolve) => {
      setDialogState({ kind: "alert", options, resolve })
    })
  }, [])

  const value = useMemo<AppDialogContextValue>(() => ({ confirm, prompt, alert }), [alert, confirm, prompt])

  let confirmBtnLabel = "Confirm"
  if (dialogState) {
    if (dialogState.kind === "alert") {
      confirmBtnLabel = dialogState.options.closeLabel ?? "OK"
    } else if ("confirmLabel" in dialogState.options) {
      confirmBtnLabel = dialogState.options.confirmLabel ?? "Confirm"
    }
  }

  return (
    <AppDialogContext.Provider value={value}>
      {children}
      <Dialog
        open={dialogState !== null}
        onOpenChange={(open) => {
          if (open || !dialogState) return
          resolveCancel()
        }}
      >
        <DialogContent
          size="sm"
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || !dialogState || dialogState.kind !== "confirm") return
            event.preventDefault()
            resolveConfirm()
          }}
        >
          {dialogState ? (
            <>
              <DialogBody className="space-y-4">
                <DialogTitle>{dialogState.options.title}</DialogTitle>
                {dialogState.options.description ? (
                  <DialogDescription>{dialogState.options.description}</DialogDescription>
                ) : null}
                {dialogState.kind === "prompt" ? (
                  <Input
                    ref={inputRef}
                    type="text"
                    value={inputValue}
                    onChange={(event) => setInputValue(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault()
                        resolveConfirm()
                      }
                    }}
                    placeholder={dialogState.options.placeholder}
                  />
                ) : null}
              </DialogBody>
              <DialogFooter>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={resolveCancel}
                  className={dialogState.kind === "alert" ? "hidden" : undefined}
                >
                  {"cancelLabel" in dialogState.options ? (dialogState.options.cancelLabel ?? "Cancel") : "Cancel"}
                </Button>
                <Button
                  variant={dialogState.kind === "confirm" ? (dialogState.options.confirmVariant ?? "default") : "secondary"}
                  size="sm"
                  onClick={resolveConfirm}
                  disabled={dialogState.kind === "prompt" && !inputValue.trim()}
                >
                  {confirmBtnLabel}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </AppDialogContext.Provider>
  )
}

export function useAppDialog() {
  const context = useContext(AppDialogContext)
  if (!context) {
    throw new Error("useAppDialog must be used within AppDialogProvider")
  }
  return context
}
