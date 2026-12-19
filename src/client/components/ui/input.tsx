import * as React from "react"
import { cn } from "../../lib/utils"

type InputProps = React.ComponentProps<"input"> & { notLoginCredential?: boolean }

function credentialAutofillOptOut(type: string | undefined) {
  return {
    autoComplete: type === "password" ? "new-password" : "off",
    "data-1p-ignore": "true",
    "data-lpignore": "true",
    "data-bwignore": "true",
    "data-form-type": "other",
  }
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, notLoginCredential, ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        {...(notLoginCredential ? credentialAutofillOptOut(type) : {})}
        className={cn(
          "flex w-full rounded-[9px] border border-input bg-background p-[11px] text-sm leading-[1.45] text-foreground pointer-coarse:leading-[20.3px] placeholder:text-placeholder focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input }
