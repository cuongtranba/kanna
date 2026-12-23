import { useEffect, useMemo, useRef } from "react"
import { STAGGER_LIMIT } from "#client/lib/motion/index.ts"

export interface ArrivingRows {
  indexOf(rowId: string): number | undefined
}

interface IdentifiedRow {
  readonly id: string
}

export function useArrivingRows(
  rows: readonly IdentifiedRow[],
  resetKey: string | null,
): ArrivingRows {
  const arrivingRef = useRef<Map<string, number>>(new Map())
  const previousLastIdRef = useRef<string | null>(null)
  const seededChatRef = useRef<string | null>(null)

  useEffect(() => {
    const previousLastId = previousLastIdRef.current
    previousLastIdRef.current = rows.at(-1)?.id ?? null
    if (seededChatRef.current !== resetKey) {
      seededChatRef.current = resetKey
      arrivingRef.current = new Map()
      return
    }

    const previousLastIndex = previousLastId === null ? -1 : rows.map((row) => row.id).lastIndexOf(previousLastId)
    if (previousLastId !== null && previousLastIndex === -1) {
      arrivingRef.current = new Map()
      return
    }

    const next = new Map<string, number>()
    for (const [index, row] of rows.slice(previousLastIndex + 1).entries()) {
      next.set(row.id, Math.min(index, STAGGER_LIMIT - 1))
    }
    arrivingRef.current = next
  }, [rows, resetKey])

  return useMemo<ArrivingRows>(() => ({
    indexOf: (rowId: string) => arrivingRef.current.get(rowId),
  }), [])
}
