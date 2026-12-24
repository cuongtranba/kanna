import { describe, expect, test, vi } from "vite-plus/test"
import { act } from "react"
import type { AskUserQuestionAnswerMap, AskUserQuestionItem } from "#shared/types.ts"
import { buttonNamed, clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
import { makeFakeTimerPort } from "#client/adapters/testing/makeFakePorts.ts"
import { AskUserQuestionInteractive } from "#client/components/messages/AskUserQuestionInteractive.tsx"

function singleQuestion(): AskUserQuestionItem[] {
  return [{
    question: "Pick one",
    header: "Q",
    multiSelect: false,
    options: [
      { label: "Alpha", description: "" },
      { label: "Beta", description: "" },
    ],
  }]
}

describe("AskUserQuestionInteractive — basic render", () => {
  test("renders the question text and option labels", async () => {
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    const { container } = await mountElement(
      <AskUserQuestionInteractive questions={singleQuestion()} onSubmit={onSubmit} />,
    )

    expect(container.textContent).toContain("Pick one")
    expect(container.textContent).toContain("Alpha")
    expect(container.textContent).toContain("Beta")
  })

  test("renders the question header above the question text when provided", async () => {
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)
    const questions: AskUserQuestionItem[] = [{
      question: "Pick one",
      header: "Section 5 approval",
      multiSelect: false,
      options: [{ label: "Alpha", description: "" }],
    }]

    const { container } = await mountElement(
      <AskUserQuestionInteractive questions={questions} onSubmit={onSubmit} />,
    )

    expect(container.textContent).toContain("Section 5 approval")
    expect(container.textContent).toContain("Pick one")
  })
})

describe("AskUserQuestionInteractive — single-select submit", () => {
  test("clicking an option then Submit calls onSubmit with answer map keyed by question text", async () => {
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    const { container } = await mountElement(
      <AskUserQuestionInteractive questions={singleQuestion()} onSubmit={onSubmit} />,
    )

    const alphaBtn = buttonNamed(container, "Alpha")
    expect(alphaBtn).toBeDefined()
    await clickOn(alphaBtn)

    const submitBtn = buttonNamed(container, "Submit")
    expect(submitBtn).toBeDefined()
    await clickOn(submitBtn)

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0]![0]).toEqual({ "Pick one": ["Alpha"] })
  })

  test("uses question.id over question text when id is present", async () => {
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)
    const questions: AskUserQuestionItem[] = [{
      id: "qid-1",
      question: "Pick one",
      multiSelect: false,
      options: [{ label: "Alpha", description: "" }, { label: "Beta", description: "" }],
    }]

    const { container } = await mountElement(
      <AskUserQuestionInteractive questions={questions} onSubmit={onSubmit} />,
    )

    await clickOn(buttonNamed(container, "Beta"))

    await clickOn(buttonNamed(container, "Submit"))

    expect(onSubmit.mock.calls[0]![0]).toEqual({ "qid-1": ["Beta"] })
  })
})

function twoQuestions(): AskUserQuestionItem[] {
  return [
    { question: "First?", header: "F", multiSelect: false, options: [{ label: "F1", description: "" }, { label: "F2", description: "" }] },
    { question: "Second?", header: "S", multiSelect: false, options: [{ label: "S1", description: "" }, { label: "S2", description: "" }] },
  ]
}

describe("AskUserQuestionInteractive — slide nav", () => {
  test("single-select pick on Q1 auto-advances to Q2 after 150 ms", async () => {
    const timer = makeFakeTimerPort()
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    const { container } = await mountElement(
      <AskUserQuestionInteractive questions={twoQuestions()} onSubmit={onSubmit} ports={{ timer }} />,
    )

    expect(container.textContent).toContain("First?")
    expect(container.textContent).not.toContain("Second?")

    await clickOn(buttonNamed(container, "F1"))
    expect(container.textContent).toContain("First?")
    expect(timer.callbacks.map(({ ms }) => ms)).toEqual([150])

    await act(async () => { timer.flushTimeouts() })

    expect(container.textContent).toContain("Second?")
    expect(container.textContent).not.toContain("First?")
  })

  test("Back button on Q2 returns to Q1; not rendered on Q1", async () => {
    const timer = makeFakeTimerPort()
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    const { container } = await mountElement(
      <AskUserQuestionInteractive questions={twoQuestions()} onSubmit={onSubmit} ports={{ timer }} />,
    )

    const initialBackButtons = Array.from(container.querySelectorAll("button"))
      .filter((b) => b.querySelector("svg.lucide-chevron-left"))
    expect(initialBackButtons).toHaveLength(0)

    await clickOn(buttonNamed(container, "F1"))
    await act(async () => { timer.flushTimeouts() })

    const backBtn = Array.from(container.querySelectorAll("button"))
      .find((b) => b.querySelector("svg.lucide-chevron-left"))
    expect(backBtn).toBeDefined()

    await act(async () => { backBtn!.click() })
    expect(container.textContent).toContain("First?")
  })

  test("Submit only renders on the last question", async () => {
    const timer = makeFakeTimerPort()
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    const { container } = await mountElement(
      <AskUserQuestionInteractive questions={twoQuestions()} onSubmit={onSubmit} ports={{ timer }} />,
    )

    expect(Array.from(container.querySelectorAll("button")).some((b) => b.textContent?.trim() === "Submit")).toBe(false)

    await clickOn(buttonNamed(container, "F1"))
    await act(async () => { timer.flushTimeouts() })

    await clickOn(buttonNamed(container, "S1"))

    const submitBtn = buttonNamed(container, "Submit")
    expect(submitBtn).toBeDefined()

    await clickOn(submitBtn)
    expect(onSubmit.mock.calls[0]![0]).toEqual({ "First?": ["F1"], "Second?": ["S1"] })
  })
})

describe("AskUserQuestionInteractive — multi-select", () => {
  test("multi-select picks toggle without auto-advance; Submit fires with array", async () => {
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)
    const questions: AskUserQuestionItem[] = [{
      question: "Pick many",
      multiSelect: true,
      options: [
        { label: "Alpha", description: "" },
        { label: "Beta", description: "" },
        { label: "Gamma", description: "" },
      ],
    }]

    const { container } = await mountElement(
      <AskUserQuestionInteractive questions={questions} onSubmit={onSubmit} />,
    )

    await clickOn(buttonNamed(container, "Alpha"))
    await clickOn(buttonNamed(container, "Beta"))
    expect(onSubmit).toHaveBeenCalledTimes(0)

    await clickOn(buttonNamed(container, "Submit"))
    expect(onSubmit.mock.calls[0]![0]["Pick many"]).toContain("Alpha")
    expect(onSubmit.mock.calls[0]![0]["Pick many"]).toContain("Beta")
    expect(onSubmit.mock.calls[0]![0]["Pick many"]).not.toContain("Gamma")
  })

  test("multi-select ticks and submits an option whose label contains a comma", async () => {
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)
    const questions: AskUserQuestionItem[] = [{
      question: "Pick many",
      multiSelect: true,
      options: [
        { label: "Point to wiki", description: "" },
        { label: "Measure, don't trust estimates", description: "" },
        { label: "Memory budget guardrail", description: "" },
      ],
    }]

    const { container } = await mountElement(<AskUserQuestionInteractive questions={questions} onSubmit={onSubmit} />)

    await clickOn(buttonNamed(container, "Measure, don't trust estimates"))
    expect(buttonNamed(container, "Measure, don't trust estimates").querySelector("svg")).not.toBeNull()
    await clickOn(buttonNamed(container, "Measure, don't trust estimates"))
    expect(buttonNamed(container, "Measure, don't trust estimates").querySelector("svg")).toBeNull()

    await clickOn(buttonNamed(container, "Point to wiki"))
    await clickOn(buttonNamed(container, "Measure, don't trust estimates"))
    await clickOn(buttonNamed(container, "Memory budget guardrail"))
    expect(buttonNamed(container, "Measure, don't trust estimates").querySelector("svg")).not.toBeNull()

    await clickOn(buttonNamed(container, "Submit"))
    expect(onSubmit.mock.calls[0]![0]["Pick many"]).toEqual([
      "Point to wiki",
      "Measure, don't trust estimates",
      "Memory budget guardrail",
    ])
  })
})

function setInputValue(input: HTMLInputElement, value: string): void {
  const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!
  nativeSetter.call(input, value)
  input.focus()
  input.dispatchEvent(new Event("input", { bubbles: true }))
  input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true }))
}

describe("AskUserQuestionInteractive — Other input", () => {
  test("typing in Other input then Submit produces answer with the typed value", async () => {
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    const { container } = await mountElement(
      <AskUserQuestionInteractive questions={singleQuestion()} onSubmit={onSubmit} />,
    )

    const input = container.querySelector("input[type=text]") as HTMLInputElement
    expect(input).toBeDefined()
    await act(async () => {
      setInputValue(input, "Custom answer")
    })

    await clickOn(buttonNamed(container, "Submit"))

    expect(onSubmit.mock.calls[0]![0]).toEqual({ "Pick one": ["Custom answer"] })
  })

  test("free-text-only question (no options) submits the typed value", async () => {
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)
    const questions: AskUserQuestionItem[] = [{
      question: "Anything?",
      multiSelect: false,
    }]

    const { container } = await mountElement(
      <AskUserQuestionInteractive questions={questions} onSubmit={onSubmit} />,
    )

    expect(container.querySelectorAll("button").length).toBeLessThan(3)
    const input = container.querySelector("input[type=text]") as HTMLInputElement
    await act(async () => {
      setInputValue(input, "freeform")
    })

    await clickOn(buttonNamed(container, "Submit"))

    expect(onSubmit.mock.calls[0]![0]).toEqual({ "Anything?": ["freeform"] })
  })
})

describe("AskUserQuestionInteractive — onCancel + edges", () => {
  test("onCancel undefined hides Cancel button", async () => {
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    const { container } = await mountElement(
      <AskUserQuestionInteractive questions={singleQuestion()} onSubmit={onSubmit} />,
    )

    expect(Array.from(container.querySelectorAll("button")).some((b) => b.textContent?.trim() === "Cancel")).toBe(false)
  })

  test("onCancel supplied: Cancel button calls it without invoking onSubmit", async () => {
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)
    const onCancel = vi.fn(() => undefined)

    const { container } = await mountElement(
      <AskUserQuestionInteractive questions={singleQuestion()} onSubmit={onSubmit} onCancel={onCancel} />,
    )

    const cancelBtn = buttonNamed(container, "Cancel")
    expect(cancelBtn).toBeDefined()
    await clickOn(cancelBtn)

    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onSubmit).toHaveBeenCalledTimes(0)
  })

  test("questions=[] renders nothing", async () => {
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    const { container } = await mountElement(
      <AskUserQuestionInteractive questions={[]} onSubmit={onSubmit} />,
    )

    expect(container.textContent).toBe("")
  })
})
