import { act } from "react"
import { describe, expect, test } from "vite-plus/test"
import { renderClientMarkup } from "../../../lib/testing/renderClientMarkup"
import { FULL_ACCESS_HARNESS, NEW_PROJECT_HARNESS, type HarnessProfile } from "../../../../shared/harness-profile"
import { HarnessDialog } from "./HarnessDialog"

function props(overrides: Partial<Parameters<typeof HarnessDialog>[0]> = {}) {
  return {
    open: true,
    onOpenChange: () => undefined,
    title: "Backend API",
    profile: NEW_PROJECT_HARNESS,
    onSave: () => undefined,
    ...overrides,
  }
}

const buttonLabelled = (label: string) => [...document.body.querySelectorAll("button")].find((button) => button.textContent === label)

describe("HarnessDialog", () => {
  test("puts the boundary first and explains each choice in a line", async () => {
    const { cleanup } = await renderClientMarkup(<HarnessDialog {...props()} />)
    try {
      const text = document.body.textContent ?? ""
      expect(text.indexOf("Boundary")).toBeGreaterThan(-1)
      expect(text.indexOf("Boundary")).toBeLessThan(text.indexOf("Identity"))
      expect(text).toContain("Agents write only inside this project")
      await act(async () => { buttonLabelled("Full access")?.click() })
      expect(document.body.textContent).toContain("Agents can write anywhere on this machine")
    } finally {
      await cleanup()
    }
  })

  test("moving a project from workspace to full access says plainly that agents can then write anywhere on the machine", async () => {
    const { cleanup } = await renderClientMarkup(<HarnessDialog {...props()} />)
    try {
      expect(document.body.textContent).not.toContain("including files outside the project")
      await act(async () => { buttonLabelled("Full access")?.click() })
      expect(document.body.textContent).toContain("able to write anywhere on this machine, including files outside the project")
    } finally {
      await cleanup()
    }
  })

  test("a project that is already full access carries no warning", async () => {
    const { cleanup } = await renderClientMarkup(<HarnessDialog {...props({ profile: FULL_ACCESS_HARNESS })} />)
    try {
      expect(document.body.textContent).not.toContain("including files outside the project")
    } finally {
      await cleanup()
    }
  })

  test("saving hands back the edited profile and closes the dialog", async () => {
    const saved: HarnessProfile[] = []
    const closed: boolean[] = []
    const { cleanup } = await renderClientMarkup(
      <HarnessDialog {...props({ onSave: (profile) => saved.push(profile), onOpenChange: (open) => closed.push(open) })} />,
    )
    try {
      await act(async () => { buttonLabelled("Full access")?.click() })
      await act(async () => { buttonLabelled("Save")?.click() })
      expect(saved).toEqual([{ ...NEW_PROJECT_HARNESS, boundary: "full" }])
      expect(closed).toEqual([false])
    } finally {
      await cleanup()
    }
  })

  test("an invalid entry keeps the dialog open and shows why", async () => {
    const saved: HarnessProfile[] = []
    const { cleanup } = await renderClientMarkup(<HarnessDialog {...props({ onSave: (profile) => saved.push(profile) })} />)
    try {
      await act(async () => { buttonLabelled("Allowlist")?.click() })
      const domains = document.body.querySelector("textarea")
      if (!domains) throw new Error("expected the domains box")
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(domains, "not a domain")
        domains.dispatchEvent(new Event("input", { bubbles: true }))
      })
      await act(async () => { buttonLabelled("Save")?.click() })
      expect(saved).toEqual([])
      expect(document.body.querySelector("[role=alert]")?.textContent).toContain("allowedDomains")
    } finally {
      await cleanup()
    }
  })
})
