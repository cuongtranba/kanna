import { useLayoutEffect, useRef } from "react"
import { cn } from "#client/lib/utils.ts"
import { drawLandscape, readLandscapePalette } from "#client/lib/landscape.ts"
import { useOptionalResolvedTheme } from "#client/hooks/useTheme.tsx"

export interface LandscapeCanvasProps {
  readonly seed: number
  readonly scale: number
  readonly className?: string
}

export function LandscapeCanvas({ seed, scale, className }: LandscapeCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const resolvedTheme = useOptionalResolvedTheme()
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const style = getComputedStyle(canvas)
    drawLandscape(canvas, seed, scale, readLandscapePalette((name) => style.getPropertyValue(name)))
  }, [seed, scale, resolvedTheme])
  return <canvas ref={ref} aria-hidden className={cn("pointer-events-none block", className)} />
}
