import { expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { Notice, noticeRole } from "#client/components/ui/notice.tsx"
import { stateMarkStrokes } from "#client/lib/stateMark.ts"

test("draws the state mark of its tone beside the title and the meta line", () => {
  const html = renderToStaticMarkup(<Notice tone="attention" placement="inline" title="Reconnecting to Kanna" meta="Sending is paused." />)
  expect(html).toContain("Reconnecting to Kanna")
  expect(html).toContain("Sending is paused.")
  expect(html.match(/<line /g)).toHaveLength(stateMarkStrokes("half").length)
})

test("a failed notice differs from a finished one in shape, not only in colour", () => {
  const failed = renderToStaticMarkup(<Notice tone="destructive" placement="row" title="Turn failed" />)
  const finished = renderToStaticMarkup(<Notice tone="muted" placement="row" title="Finished" />)
  const lines = (html: string) => html.match(/<line [^>]*>/g)?.map((line) => line.replace(/ stroke="[^"]*"/, ""))
  expect(lines(failed)).not.toEqual(lines(finished))
})

test("only a toast floats: a row and an inline notice carry no shadow", () => {
  const placed = (placement: "row" | "toast" | "inline") => renderToStaticMarkup(<Notice tone="muted" placement={placement} title="x" />)
  expect(placed("toast")).toContain("shadow-dialog")
  expect(placed("row")).not.toContain("shadow")
  expect(placed("inline")).not.toContain("shadow")
})

test("a failure interrupts a screen reader and everything else waits its turn", () => {
  expect(noticeRole("destructive")).toBe("alert")
  expect(noticeRole("attention")).toBe("status")
  expect(noticeRole("muted")).toBe("status")
})

test("actions sit beside the text and hold their width", () => {
  const html = renderToStaticMarkup(<Notice tone="muted" placement="toast" title="Archived" actions={<button type="button">Undo</button>} />)
  expect(html).toContain("Undo")
  expect(html).toContain("shrink-0")
})
