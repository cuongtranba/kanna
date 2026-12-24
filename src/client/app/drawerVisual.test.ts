import { describe, expect, test } from "vite-plus/test"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { makeFakeDomPort, makeFakeTimerPort } from "#client/adapters/testing/makeFakePorts.ts"
import { createDrawerVisual } from "#client/app/drawerVisual.ts"


interface Recorded {
  dom: DomPort
  timer: TimerPort
  props: Array<[string, string]>
  classes: Array<[string, boolean]>
  runTimers(): void
}

function recordingPorts(options: { reduceMotion?: boolean } = {}): Recorded {
  const props: Array<[string, string]> = []
  const classes: Array<[string, boolean]> = []
  const timeouts = new Map<number, () => void>()
  let nextTimeout = 1

  const dom: DomPort = {
    ...makeFakeDomPort(),
    setDocumentElementStyleProperty: (property: string, value: string) => {
      props.push([property, value])
    },
    toggleDocumentElementClass: (className: string, force: boolean) => {
      classes.push([className, force])
    },
    matchesMediaQuery: () => options.reduceMotion === true,
  }

  const timer: TimerPort = {
    ...makeFakeTimerPort(),
    setTimeout: (handler: () => void) => {
      const id = nextTimeout++
      timeouts.set(id, handler)
      return id
    },
    clearTimeout: (id: number) => {
      timeouts.delete(id)
    },
  }

  return {
    dom,
    timer,
    props,
    classes,
    runTimers: () => {
      const due = [...timeouts.values()]
      timeouts.clear()
      for (const handler of due) handler()
    },
  }
}

describe("drawerVisual", () => {
  test("the first track arms the class, and progress rides a CSS variable", () => {
    const ports = recordingPorts()
    const visual = createDrawerVisual(ports.dom, ports.timer)

    visual.track(0.25)
    visual.track(0.5)

    expect(ports.classes).toEqual([["kanna-drawer-dragging", true]])
    expect(ports.props).toEqual([
      ["--kanna-drawer-progress", "0.25"],
      ["--kanna-drawer-progress", "0.5"],
    ])
  })

  test("settling reaches the target and releases the class", async () => {
    const ports = recordingPorts()
    const visual = createDrawerVisual(ports.dom, ports.timer)

    visual.track(0.6)
    const settled = visual.settle(1)
    ports.runTimers()
    await settled

    expect(ports.props.at(-1)).toEqual(["--kanna-drawer-progress", ""])
    expect(ports.classes.at(-1)).toEqual(["kanna-drawer-dragging", false])
  })

  test("reduced motion jumps to the end state in one write", async () => {
    const ports = recordingPorts({ reduceMotion: true })
    const visual = createDrawerVisual(ports.dom, ports.timer)

    visual.track(0.3)
    await visual.settle(1)

    const progressWrites = ports.props.filter(([, value]) => value !== "")
    expect(progressWrites).toEqual([
      ["--kanna-drawer-progress", "0.3"],
      ["--kanna-drawer-progress", "1"],
    ])
    expect(ports.classes.at(-1)).toEqual(["kanna-drawer-dragging", false])
  })

  test("a cancelled gesture releases without animating", () => {
    const ports = recordingPorts()
    const visual = createDrawerVisual(ports.dom, ports.timer)

    visual.track(0.4)
    visual.release()

    expect(ports.classes.at(-1)).toEqual(["kanna-drawer-dragging", false])
    expect(ports.props.at(-1)).toEqual(["--kanna-drawer-progress", ""])
  })

  test("releasing twice is harmless, and settling without a drag does nothing", async () => {
    const ports = recordingPorts()
    const visual = createDrawerVisual(ports.dom, ports.timer)

    visual.release()
    await visual.settle(1)
    expect(ports.classes).toEqual([])
    expect(ports.props).toEqual([])

    visual.track(0.4)
    visual.release()
    visual.release()
    expect(ports.classes.filter(([, force]) => !force)).toHaveLength(1)
  })

  test("presenting a tapped open slides the drawer in from the closed edge and releases it", async () => {
    const ports = recordingPorts()
    const visual = createDrawerVisual(ports.dom, ports.timer)

    const presented = visual.present(1)
    ports.runTimers()
    await presented

    expect(ports.props[0]).toEqual(["--kanna-drawer-progress", "0"])
    expect(ports.props.at(-1)).toEqual(["--kanna-drawer-progress", ""])
    expect(ports.classes).toEqual([["kanna-drawer-dragging", true], ["kanna-drawer-dragging", false]])
  })

  test("presenting the edge a swipe already settled at does not replay the motion", async () => {
    const ports = recordingPorts()
    const visual = createDrawerVisual(ports.dom, ports.timer)
    visual.track(0.4)
    const settled = visual.settle(0)
    ports.runTimers()
    await settled
    const writes = ports.props.length

    await visual.present(0)

    expect(ports.props).toHaveLength(writes)
  })
  test("a close asked for while the drawer is still opening turns it back and leaves it closed", async () => {
    const ports = recordingPorts()
    const visual = createDrawerVisual(ports.dom, ports.timer)

    const opening = visual.present(1)
    const closing = visual.present(0)
    ports.runTimers()
    await Promise.all([opening, closing])

    const progressWrites = ports.props.filter(([, value]) => value !== "")
    expect(progressWrites.at(-1)).toEqual(["--kanna-drawer-progress", "0"])
    expect(ports.props.at(-1)).toEqual(["--kanna-drawer-progress", ""])
    expect(ports.classes).toEqual([["kanna-drawer-dragging", true], ["kanna-drawer-dragging", false]])
  })

  test("a finger that catches the opening drawer keeps it: the cut-off motion's late timeout neither opens nor releases it", async () => {
    const ports = recordingPorts()
    const visual = createDrawerVisual(ports.dom, ports.timer)

    const opening = visual.present(1)
    visual.track(0.4)
    ports.runTimers()
    await opening

    expect(ports.props.at(-1)).toEqual(["--kanna-drawer-progress", "0.4"])
    expect(ports.classes).toEqual([["kanna-drawer-dragging", true]])
  })

  test("asking again for the edge the drawer is already moving to keeps that motion instead of restarting it", async () => {
    const ports = recordingPorts()
    const visual = createDrawerVisual(ports.dom, ports.timer)

    const first = visual.present(1)
    const again = visual.present(1)
    ports.runTimers()
    await Promise.all([first, again])

    expect(ports.props.filter(([, value]) => value === "0")).toHaveLength(1)
    expect(ports.classes).toEqual([["kanna-drawer-dragging", true], ["kanna-drawer-dragging", false]])
  })
})
