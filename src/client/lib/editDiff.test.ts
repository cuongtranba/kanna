import { expect, test } from "vite-plus/test"
import { countEditLines, diffLines, locateEditInFile } from "#client/lib/editDiff.ts"

const FILE = ["func price(src *Price) *Price {", "\tif src == nil {", "\t\treturn nil", "\t}", "\treturn convert(src)", "}", ""].join("\n")

test("an edit is found in the file with the lines around it kept whole", () => {
  const located = locateEditInFile(FILE, { oldString: "\treturn convert(src)", newString: "\tif src == nil {\n\t\treturn nil\n\t}\n\treturn convert(src)" })
  expect(located).toEqual({
    before: ["func price(src *Price) *Price {"],
    changed: [
      { type: "added", text: "\tif src == nil {" },
      { type: "added", text: "\t\treturn nil" },
      { type: "added", text: "\t}" },
      { type: "context", text: "\treturn convert(src)" },
    ],
    after: ["}"],
  })
})

test("an edit inside a line shows the whole old and new line", () => {
  const located = locateEditInFile("a\nlet total = count + 1\nb", { oldString: "count - 1", newString: "count + 1" })
  expect(located?.changed).toEqual([
    { type: "removed", text: "let total = count - 1" },
    { type: "added", text: "let total = count + 1" },
  ])
  expect(located?.before).toEqual(["a"])
  expect(located?.after).toEqual(["b"])
})

test("an edit the file no longer holds, or one that only deleted text, is not located", () => {
  expect(locateEditInFile(FILE, { oldString: "x", newString: "not in the file" })).toBeNull()
  expect(locateEditInFile(FILE, { oldString: "\treturn nil", newString: "" })).toBeNull()
})

test("added and removed lines are counted", () => {
  expect(countEditLines(diffLines("a\nb\nc", "a\nc\nd\ne"))).toEqual({ added: 2, removed: 1 })
})
