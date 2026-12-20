import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { cn } from "../../lib/utils"
import { FOCUS_FALLBACK_IGNORE_ATTRIBUTE } from "../../lib/focusOverlay"
import { Button, type ButtonProps } from "./button"
import { WorkspaceIcon } from "../workspace/WorkspaceIcon"
import { TOUCH_HIT_AREA } from "../../app/ChatPage/detail/cardActions"
import { domAdapter } from "../../adapters/dom.adapter"
import type { FocusReturnTarget } from "../../ports/domPort"

const Dialog = DialogPrimitive.Root
const DialogTrigger = DialogPrimitive.Trigger
const DialogClose = DialogPrimitive.Close
const DialogPortal = DialogPrimitive.Portal

const DialogOverlay = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      "kanna-dialog-overlay fixed inset-0 z-50 bg-backdrop",
      className,
    )}
    {...props}
  />
))
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName

const sizeClasses = {
  sm: "max-w-[min(24rem,calc(100%-34px))]",
  md: "max-w-[min(520px,calc(100%-34px))]",
  lg: "max-w-[min(600px,calc(100%-34px))]",
}

interface OpenerHandoff {
  readonly dialog: string
  readonly opener: FocusReturnTarget
  taken: boolean
}

let remountedOpener: OpenerHandoff | null = null

function dialogIdentity(content: HTMLElement): string {
  const titleId = content.getAttribute("aria-labelledby")
  const title = [...content.querySelectorAll("[id]")].find((element) => element.id === titleId)
  return (title?.textContent ?? "").replace(/\s+/g, " ").trim()
}

const DialogContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    size?: "sm" | "md" | "lg"
    returnFocusRef?: React.RefObject<HTMLElement | null>
    focusCloseOnOpen?: boolean
    backdropBlur?: "app-shell" | "dim-layer"
  }
>(({ className, children, size = "md", returnFocusRef, focusCloseOnOpen = false, backdropBlur = "app-shell", onCloseAutoFocus, onOpenAutoFocus, ...props }, ref) => {
  const closeRef = React.useRef<HTMLButtonElement>(null)
  const openerRef = React.useRef<FocusReturnTarget | null>(null)
  const identityRef = React.useRef<string | null>(null)
  const handoffRef = React.useRef<OpenerHandoff | null>(null)
  React.useEffect(() => () => {
    const opener = openerRef.current
    const dialog = identityRef.current
    if (opener === null || dialog === null) return
    handoffRef.current = { dialog, opener, taken: false }
    remountedOpener = handoffRef.current
  }, [])
  const handleOpenAutoFocus = (event: Event) => {
    const content = event.target instanceof HTMLElement ? event.target : null
    const dialog = content === null ? null : dialogIdentity(content)
    identityRef.current = dialog
    const invoker = domAdapter.takeInvoker()
    const outside = invoker !== null && content !== null && !content.contains(invoker.element)
    const inherited = !outside && remountedOpener !== null && !remountedOpener.taken && remountedOpener.dialog === dialog ? remountedOpener : null
    if (inherited) {
      inherited.taken = true
      remountedOpener = null
    }
    openerRef.current = outside ? invoker : inherited?.opener ?? null
    onOpenAutoFocus?.(event)
    if (!focusCloseOnOpen || event.defaultPrevented) return
    event.preventDefault()
    closeRef.current?.focus()
  }
  const handleCloseAutoFocus = (event: Event) => {
    const opener = openerRef.current
    openerRef.current = null
    if (handoffRef.current?.taken) {
      event.preventDefault()
      return
    }
    if (remountedOpener === handoffRef.current) remountedOpener = null
    if (returnFocusRef?.current && domAdapter.returnFocus([returnFocusRef.current, opener])) {
      event.preventDefault()
      return
    }
    onCloseAutoFocus?.(event)
    if (event.defaultPrevented) return
    if (domAdapter.returnFocus([opener])) event.preventDefault()
  }
  return (
  <DialogPortal>
    <DialogOverlay data-backdrop-blur={backdropBlur} />
    <DialogPrimitive.Content
      ref={ref}
      {...{ [FOCUS_FALLBACK_IGNORE_ATTRIBUTE]: "" }}
      className={cn(
        "kanna-dialog-content fixed inset-0 z-50 m-auto h-fit w-[94vw] rounded-[18px] border border-border bg-card p-[18px] text-foreground shadow-dialog outline-none",
        "max-h-[min(85dvh,calc(100dvh-2rem))] flex flex-col gap-3",
        sizeClasses[size],
        className,
      )}
      onCloseAutoFocus={handleCloseAutoFocus}
      onOpenAutoFocus={handleOpenAutoFocus}
      {...props}
    >
      {children}
      <DialogPrimitive.Close ref={closeRef} className={cn(TOUCH_HIT_AREA, "absolute right-[18px] top-[18px] flex h-[34px] w-[38px] cursor-pointer items-center justify-center gap-[9px] rounded-[9px] px-[10px] py-2 text-sm leading-[1.45] text-foreground transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand disabled:pointer-events-none")}>
        <WorkspaceIcon name="close" />
        <span className="sr-only">Close</span>
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </DialogPortal>
  )
})
DialogContent.displayName = DialogPrimitive.Content.displayName

function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("shrink-0 flex flex-col gap-1", className)}
      {...props}
    />
  )
}

function DialogTitleRow({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex min-h-[34px] min-w-0 shrink-0 items-center gap-[9px]", className)} {...props} />
}

function DialogTitle({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn("my-[1.775px] w-fit min-w-0 max-w-[calc(100%-47px)] text-21 font-semibold leading-[1.45] tracking-[-0.65px] text-foreground", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

function DialogBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("-mx-[18px] -my-1 flex-1 min-h-0 overflow-y-auto px-[18px] py-1", className)} {...props} />
}

function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "shrink-0 flex flex-wrap justify-end gap-2",
        className,
      )}
      {...props}
    />
  )
}

function DialogPrimaryButton({ className, ...props }: ButtonProps) {
  return <Button className={className} {...props} />
}

function DialogGhostButton({ className, ...props }: ButtonProps) {
  return <Button variant="ghost" className={className} {...props} />
}

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitleRow,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
  DialogPrimaryButton,
  DialogGhostButton,
}
