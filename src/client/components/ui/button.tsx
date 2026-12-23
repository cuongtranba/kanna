import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "#client/lib/utils.ts"
import { Spinner } from "#client/components/ui/spinner.tsx"

const buttonVariants = cva(
  "touch-manipulation inline-flex items-center justify-center gap-[9px] whitespace-nowrap cursor-pointer rounded-[9px] text-sm transition-[colors,transform] duration-150 active:scale-[0.955] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-brand disabled:pointer-events-none disabled:active:scale-100",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover disabled:bg-primary/50 disabled:text-primary-foreground/90",
        juicy: "bg-logo text-primary-foreground disabled:text-primary-foreground/50 hover:bg-logo/90",
        destructive: "bg-destructive-filled text-destructive-filled-foreground hover:bg-destructive-filled/90",
        outline:
          "border border-input bg-card hover:bg-hover disabled:bg-transparent disabled:text-foreground/50 disabled:border-input/90",
        secondary:
          "bg-transparent border border-border text-secondary-foreground hover:bg-hover disabled:text-secondary-foreground/50",
        ghost: "bg-transparent hover:bg-hover disabled:opacity-50",
        link: "text-primary disabled:text-primary/50 underline-offset-4 hover:underline",
        none: "",
      },
      size: {
        default: "h-9 px-[10px] py-2 max-md:min-h-11",
        sm: "h-8 px-3 max-md:min-h-11",
        lg: "h-10 px-4",
        icon: "h-[34px] w-[38px] max-md:min-h-11 max-md:min-w-11",
        "icon-mobile": "h-11 w-11 md:h-[34px] md:w-[38px]",
        none: "",
        "icon-sm": "h-8 w-8 max-md:min-h-11 max-md:min-w-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
  VariantProps<typeof buttonVariants> {
  pending?: boolean
}

function isIconSize(size: ButtonProps["size"]): boolean {
  return typeof size === "string" && size.startsWith("icon")
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", pending = false, disabled, children, ...props }, ref) => {
    return (
      <button
        type={type}
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || pending}
        aria-busy={pending || undefined}
        {...props}
      >
        {pending ? <Spinner /> : null}
        {pending && isIconSize(size) ? null : children}
      </button>
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
