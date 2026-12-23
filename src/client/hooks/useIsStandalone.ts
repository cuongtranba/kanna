import { useState, useEffect } from "react"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"

const STANDALONE_QUERY = "(display-mode: standalone)"

export function useIsStandalone(ports: { dom: DomPort } = { dom: domAdapter }) {
  const [isStandalone, setIsStandalone] = useState(() => {
    const isIOSStandalone = ports.dom.isIOSStandalone()
    const isDisplayStandalone = ports.dom.matchesMediaQuery(STANDALONE_QUERY)
    return isIOSStandalone || isDisplayStandalone
  })

  useEffect(() => {
    return ports.dom.addMediaQueryListener(STANDALONE_QUERY, (matches) => {
      setIsStandalone(matches || ports.dom.isIOSStandalone())
    })
  }, [ports.dom])

  return isStandalone
}
