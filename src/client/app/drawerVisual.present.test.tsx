import { expect, test } from "vite-plus/test"
import { mountElement } from "#client/lib/testing/mountView.tsx"
import { usePresentDrawerOnToggle, type DrawerVisual } from "#client/app/drawerVisual.ts"

async function mountToggle(enabled: boolean) {
  const presented: Array<0 | 1> = []
  const visual: DrawerVisual = {
    track: () => {},
    settle: async () => {},
    present: async (target) => { presented.push(target) },
    release: () => {},
  }
  function Probe({ open }: { open: boolean }) {
    usePresentDrawerOnToggle(open, enabled, visual)
    return null
  }
  const view = await mountElement(<Probe open={false} />)
  return { presented, setOpen: (open: boolean) => view.render(<Probe open={open} />) }
}

test("toggling the sidebar on a phone presents the drawer, but the first render does not", async () => {
  const toggle = await mountToggle(true)
  expect(toggle.presented).toEqual([])

  await toggle.setOpen(true)
  await toggle.setOpen(false)

  expect(toggle.presented).toEqual([1, 0])
})

test("toggling the docked desktop sidebar presents nothing", async () => {
  const toggle = await mountToggle(false)

  await toggle.setOpen(true)

  expect(toggle.presented).toEqual([])
})
