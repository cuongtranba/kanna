import type { ComponentPropsWithoutRef, FC, ReactNode } from "react"

import { cn } from "#client/lib/utils.ts"

export type AnimatedShinyTextProps = ComponentPropsWithoutRef<"span"> & {
  animate?: boolean
  children?: ReactNode
}

export const AnimatedShinyText: FC<AnimatedShinyTextProps> = ({
  children,
  className,
  animate = true,
  ...rest
}) => {
  return (
    <span
      className={cn(
        "mx-auto max-w-md text-muted-foreground",
        animate && "animate-shiny-pulse",
        className,
      )}
      {...rest}
    >
      {children}
    </span>
  )
}
