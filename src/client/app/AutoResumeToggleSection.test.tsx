import { expect, test } from "vite-plus/test"
import { act } from "react"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { AutoResumeToggleSection } from "#client/app/AutoResumeToggleSection.tsx"

test.each([
  { checked: false, next: true },
  { checked: true, next: false },
])("shows $checked and asks for $next when clicked", async ({ checked, next }) => {
  const changes: boolean[] = []
  const { cleanup } = await renderForLoopCheck(
    <AutoResumeToggleSection checked={checked} onChange={(value) => { changes.push(value) }} />
  )
  try {
    const checkbox = document.querySelector<HTMLInputElement>('input[type="checkbox"]')
    expect(checkbox?.checked).toBe(checked)
    await act(async () => {
      checkbox?.click()
    })
    expect(changes).toEqual([next])
  } finally {
    await cleanup()
  }
})
