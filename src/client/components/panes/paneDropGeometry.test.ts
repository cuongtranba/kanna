import { describe, expect, test } from "vite-plus/test"
import {
  MERGE_ZONE_RATIO,
  resolvePaneDropIntent,
} from "#client/components/panes/paneDropGeometry.ts"

const rect = { left: 0, top: 0, width: 200, height: 100 }

const at = (x: number, y: number) => resolvePaneDropIntent({ pointer: { x, y }, rect })

describe("resolvePaneDropIntent", () => {
  test("the centre of the pane merges", () => {
    expect(at(100, 50)).toEqual({ kind: "merge" })
  })

  test("the merge zone spans the middle 40% on both axes", () => {
    expect(MERGE_ZONE_RATIO).toBe(0.4)

    expect(at(61, 50)).toEqual({ kind: "merge" })
    expect(at(139, 50)).toEqual({ kind: "merge" })
    expect(at(100, 31)).toEqual({ kind: "merge" })
    expect(at(100, 69)).toEqual({ kind: "merge" })
  })

  test("just outside the merge zone splits toward the nearest edge", () => {
    expect(at(59, 50)).toEqual({ kind: "split", position: "left" })
    expect(at(141, 50)).toEqual({ kind: "split", position: "right" })
    expect(at(100, 29)).toEqual({ kind: "split", position: "top" })
    expect(at(100, 71)).toEqual({ kind: "split", position: "bottom" })
  })

  test("the outer frame splits toward its own edge", () => {
    expect(at(4, 50)).toEqual({ kind: "split", position: "left" })
    expect(at(196, 50)).toEqual({ kind: "split", position: "right" })
    expect(at(100, 2)).toEqual({ kind: "split", position: "top" })
    expect(at(100, 98)).toEqual({ kind: "split", position: "bottom" })
  })

  test("a corner resolves to the proportionally nearer edge", () => {
    expect(at(10, 10)).toEqual({ kind: "split", position: "left" })
    expect(at(30, 4)).toEqual({ kind: "split", position: "top" })
  })

  test("respects the pane's offset in the page", () => {
    const offset = { left: 500, top: 300, width: 200, height: 100 }

    expect(resolvePaneDropIntent({ pointer: { x: 600, y: 350 }, rect: offset })).toEqual({
      kind: "merge",
    })
    expect(resolvePaneDropIntent({ pointer: { x: 505, y: 350 }, rect: offset })).toEqual({
      kind: "split",
      position: "left",
    })
  })

  test("clamps a pointer that has drifted outside the pane", () => {
    expect(at(-40, 50)).toEqual({ kind: "split", position: "left" })
    expect(at(240, 50)).toEqual({ kind: "split", position: "right" })
  })

  test("merges into a pane too small to split meaningfully", () => {
    const tiny = { left: 0, top: 0, width: 0, height: 0 }

    expect(resolvePaneDropIntent({ pointer: { x: 0, y: 0 }, rect: tiny })).toEqual({
      kind: "merge",
    })
  })
})
