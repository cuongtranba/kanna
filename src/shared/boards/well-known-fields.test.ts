import { describe, expect, test } from "vite-plus/test"
import { WELL_KNOWN_FIELD_NOTES, cardLabels, cardText, loadBearingFieldNote } from "#shared/boards/well-known-fields.ts"
import { buildStartWorkPrompt } from "#shared/boards/start-work.ts"
import type { Card, CardContent, FieldValue } from "#shared/boards/types.ts"

function cardWith(content: CardContent): Card {
  return {
    id: "card-1",
    boardId: "board-1",
    columnId: "col-1",
    projectId: "proj-1",
    title: "Fix the thing",
    rank: "a0",
    content,
    updatedBy: { kind: "user" },
    createdAt: 0,
    updatedAt: 0,
    archivedAt: null,
  }
}

describe("loadBearingFieldNote", () => {
  test("names a field the rest of Kanna reads, and nothing else", () => {
    expect(loadBearingFieldNote("description")).toContain("GitHub")
    expect(loadBearingFieldNote("labels")).not.toBeNull()
    expect(loadBearingFieldNote("assignee")).not.toBeNull()
    expect(loadBearingFieldNote("externalUrl")).not.toBeNull()
    expect(loadBearingFieldNote("acceptanceCriteria")).not.toBeNull()
    expect(loadBearingFieldNote("priority")).toBeNull()
    expect(loadBearingFieldNote("")).toBeNull()
  })

  test("covers every id the start-work prompt reads by name", () => {
    const probes: Readonly<Record<string, FieldValue>> = {
      description: { kind: "longtext", value: "PROBE_DESCRIPTION" },
      acceptanceCriteria: { kind: "text", value: "PROBE_ACCEPTANCE" },
      labels: { kind: "label", values: ["PROBE_LABEL"] },
      externalUrl: { kind: "url", value: "PROBE_URL" },
    }

    for (const [fieldId, value] of Object.entries(probes)) {
      const prompt = buildStartWorkPrompt(cardWith({ [fieldId]: value }), "card/1-fix", null)
      const bare = buildStartWorkPrompt(cardWith({}), "card/1-fix", null)
      expect(prompt).not.toEqual(bare)
      expect(loadBearingFieldNote(fieldId)).not.toBeNull()
    }
  })

  test("every note says what stops working", () => {
    for (const note of Object.values(WELL_KNOWN_FIELD_NOTES)) {
      expect(note.length).toBeGreaterThan(0)
      expect(/sync|Start work/i.test(note)).toBe(true)
    }
  })
})

describe("card readers", () => {
  test("cardText reads text-like values raw and nothing else", () => {
    expect(cardText({ description: { kind: "longtext", value: "  hi \n" } }, "description")).toBe("  hi \n")
    expect(cardText({ assignee: { kind: "number", value: 3 } }, "assignee")).toBeNull()
    expect(cardText({}, "externalUrl")).toBeNull()
  })

  test("cardLabels reads only label values", () => {
    expect(cardLabels({ labels: { kind: "label", values: ["a", "b"] } })).toEqual(["a", "b"])
    expect(cardLabels({ labels: { kind: "multiselect", optionIds: ["a"] } })).toEqual([])
    expect(cardLabels({})).toEqual([])
  })

  test("a prototype key is not a well-known field", () => {
    expect(loadBearingFieldNote("toString")).toBeNull()
  })
})
