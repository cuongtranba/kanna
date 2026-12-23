import * as React from "react"
import { cn } from "#client/lib/utils.ts"

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => {
  return (
    <textarea
      data-gramm="false"
      data-gramm_editor="false"
      data-enable-grammarly="false"
      data-1p-ignore
      autoComplete="off"
      className={cn(
        "flex w-full rounded-[9px] border border-input bg-background p-[11px] text-sm text-foreground placeholder:text-placeholder focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      ref={ref}
      {...props}
    />
  )
})
Textarea.displayName = "Textarea"

export { Textarea }
