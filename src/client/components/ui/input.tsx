import * as React from "react"
import { cn } from "#client/lib/utils.ts"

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
          "flex w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input }
