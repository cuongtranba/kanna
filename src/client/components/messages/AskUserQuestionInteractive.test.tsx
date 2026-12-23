import { afterEach, describe, expect, test, vi } from "vite-plus/test"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import "#client/lib/testing/setupHappyDom.ts"
import type { AskUserQuestionAnswerMap, AskUserQuestionItem } from "#shared/types.ts"
import { makeFakeTimerPort } from "#client/adapters/testing/makeFakePorts.ts"
import { AskUserQuestionInteractive } from "#client/components/messages/AskUserQuestionInteractive.tsx"

const roots: Root[] = []

function trackedRoot(container: HTMLElement): Root {
  const root = createRoot(container)
  roots.push(root)
  return root
}

afterEach(async () => {
  await act(async () => {
    for (const root of roots.splice(0)) root.unmount()
  })
})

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
    const container = document.createElement("div")
    document.body.appendChild(container)
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    await act(async () => {
      trackedRoot(container).render(
        <AskUserQuestionInteractive questions={singleQuestion()} onSubmit={onSubmit} />,
      )
    })

    expect(container.textContent).toContain("Pick one")
    expect(container.textContent).toContain("Alpha")
    expect(container.textContent).toContain("Beta")
    container.remove()
  })

  test("renders the question header above the question text when provided", async () => {
    const container = document.createElement("div")
    document.body.appendChild(container)
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)
    const questions: AskUserQuestionItem[] = [{
      question: "Pick one",
      header: "Section 5 approval",
      multiSelect: false,
      options: [{ label: "Alpha", description: "" }],
    }]

    await act(async () => {
      trackedRoot(container).render(
        <AskUserQuestionInteractive questions={questions} onSubmit={onSubmit} />,
      )
    })

    expect(container.textContent).toContain("Section 5 approval")
    expect(container.textContent).toContain("Pick one")
    container.remove()
  })
})

describe("AskUserQuestionInteractive — single-select submit", () => {
  test("clicking an option then Submit calls onSubmit with answer map keyed by question text", async () => {
    const container = document.createElement("div")
    document.body.appendChild(container)
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    await act(async () => {
      trackedRoot(container).render(
        <AskUserQuestionInteractive questions={singleQuestion()} onSubmit={onSubmit} />,
      )
    })

    const alphaBtn = Array.from(container.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "Alpha")
    expect(alphaBtn).toBeDefined()
    await act(async () => { alphaBtn!.click() })

    const submitBtn = Array.from(container.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "Submit")
    expect(submitBtn).toBeDefined()
    await act(async () => { submitBtn!.click() })

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0]![0]).toEqual({ "Pick one": ["Alpha"] })
    container.remove()
  })

  test("uses question.id over question text when id is present", async () => {
    const container = document.createElement("div")
    document.body.appendChild(container)
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)
    const questions: AskUserQuestionItem[] = [{
      id: "qid-1",
      question: "Pick one",
      multiSelect: false,
      options: [{ label: "Alpha", description: "" }, { label: "Beta", description: "" }],
    }]

    await act(async () => {
      trackedRoot(container).render(
        <AskUserQuestionInteractive questions={questions} onSubmit={onSubmit} />,
      )
    })

    const betaBtn = Array.from(container.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "Beta")
    await act(async () => { betaBtn!.click() })

    const submitBtn = Array.from(container.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "Submit")
    await act(async () => { submitBtn!.click() })

    expect(onSubmit.mock.calls[0]![0]).toEqual({ "qid-1": ["Beta"] })
    container.remove()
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
    const container = document.createElement("div")
    document.body.appendChild(container)
    const timer = makeFakeTimerPort()
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    await act(async () => {
      trackedRoot(container).render(
        <AskUserQuestionInteractive questions={twoQuestions()} onSubmit={onSubmit} ports={{ timer }} />,
      )
    })

    expect(container.textContent).toContain("First?")
    expect(container.textContent).not.toContain("Second?")

    const f1Btn = Array.from(container.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "F1")
    await act(async () => { f1Btn!.click() })
    expect(container.textContent).toContain("First?")
    expect(timer.callbacks.map(({ ms }) => ms)).toEqual([150])

    await act(async () => { timer.flushTimeouts() })

    expect(container.textContent).toContain("Second?")
    expect(container.textContent).not.toContain("First?")
    container.remove()
  })

  test("Back button on Q2 returns to Q1; not rendered on Q1", async () => {
    const container = document.createElement("div")
    document.body.appendChild(container)
    const timer = makeFakeTimerPort()
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    await act(async () => {
      trackedRoot(container).render(
        <AskUserQuestionInteractive questions={twoQuestions()} onSubmit={onSubmit} ports={{ timer }} />,
      )
    })

    const initialBackButtons = Array.from(container.querySelectorAll("button"))
      .filter((b) => b.querySelector("svg.lucide-chevron-left"))
    expect(initialBackButtons).toHaveLength(0)

    const f1 = Array.from(container.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "F1")
    await act(async () => { f1!.click() })
    await act(async () => { timer.flushTimeouts() })

    const backBtn = Array.from(container.querySelectorAll("button"))
      .find((b) => b.querySelector("svg.lucide-chevron-left"))
    expect(backBtn).toBeDefined()

    await act(async () => { backBtn!.click() })
    expect(container.textContent).toContain("First?")
    container.remove()
  })

  test("Submit only renders on the last question", async () => {
    const container = document.createElement("div")
    document.body.appendChild(container)
    const timer = makeFakeTimerPort()
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    await act(async () => {
      trackedRoot(container).render(
        <AskUserQuestionInteractive questions={twoQuestions()} onSubmit={onSubmit} ports={{ timer }} />,
      )
    })

    expect(Array.from(container.querySelectorAll("button")).some((b) => b.textContent?.trim() === "Submit")).toBe(false)

    const f1 = Array.from(container.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "F1")
    await act(async () => { f1!.click() })
    await act(async () => { timer.flushTimeouts() })

    const s1 = Array.from(container.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "S1")
    await act(async () => { s1!.click() })

    const submitBtn = Array.from(container.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "Submit")
    expect(submitBtn).toBeDefined()

    await act(async () => { submitBtn!.click() })
    expect(onSubmit.mock.calls[0]![0]).toEqual({ "First?": ["F1"], "Second?": ["S1"] })
    container.remove()
  })
})

describe("AskUserQuestionInteractive — multi-select", () => {
  test("multi-select picks toggle without auto-advance; Submit fires with array", async () => {
    const container = document.createElement("div")
    document.body.appendChild(container)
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

    await act(async () => {
      trackedRoot(container).render(
        <AskUserQuestionInteractive questions={questions} onSubmit={onSubmit} />,
      )
    })

    const getBtn = (label: string) =>
      Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === label)

    await act(async () => { getBtn("Alpha")!.click() })
    await act(async () => { getBtn("Beta")!.click() })
    expect(onSubmit).toHaveBeenCalledTimes(0)

    await act(async () => { getBtn("Submit")!.click() })
    expect(onSubmit.mock.calls[0]![0]["Pick many"]).toContain("Alpha")
    expect(onSubmit.mock.calls[0]![0]["Pick many"]).toContain("Beta")
    expect(onSubmit.mock.calls[0]![0]["Pick many"]).not.toContain("Gamma")
    container.remove()
  })

  test("multi-select ticks and submits an option whose label contains a comma", async () => {
    const container = document.createElement("div")
    document.body.appendChild(container)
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

    const root = trackedRoot(container)
    await act(async () => {
      root.render(<AskUserQuestionInteractive questions={questions} onSubmit={onSubmit} />)
    })

    const getBtn = (label: string) =>
      Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === label)

    await act(async () => { getBtn("Measure, don't trust estimates")!.click() })
    expect(getBtn("Measure, don't trust estimates")!.querySelector("svg")).not.toBeNull()
    await act(async () => { getBtn("Measure, don't trust estimates")!.click() })
    expect(getBtn("Measure, don't trust estimates")!.querySelector("svg")).toBeNull()

    await act(async () => { getBtn("Point to wiki")!.click() })
    await act(async () => { getBtn("Measure, don't trust estimates")!.click() })
    await act(async () => { getBtn("Memory budget guardrail")!.click() })
    expect(getBtn("Measure, don't trust estimates")!.querySelector("svg")).not.toBeNull()

    await act(async () => { getBtn("Submit")!.click() })
    expect(onSubmit.mock.calls[0]![0]["Pick many"]).toEqual([
      "Point to wiki",
      "Measure, don't trust estimates",
      "Memory budget guardrail",
    ])

    container.remove()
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
    const container = document.createElement("div")
    document.body.appendChild(container)
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    await act(async () => {
      trackedRoot(container).render(
        <AskUserQuestionInteractive questions={singleQuestion()} onSubmit={onSubmit} />,
      )
    })

    const input = container.querySelector("input[type=text]") as HTMLInputElement
    expect(input).toBeDefined()
    await act(async () => {
      setInputValue(input, "Custom answer")
    })

    const submitBtn = Array.from(container.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "Submit")
    await act(async () => { submitBtn!.click() })

    expect(onSubmit.mock.calls[0]![0]).toEqual({ "Pick one": ["Custom answer"] })
    container.remove()
  })

  test("free-text-only question (no options) submits the typed value", async () => {
    const container = document.createElement("div")
    document.body.appendChild(container)
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)
    const questions: AskUserQuestionItem[] = [{
      question: "Anything?",
      multiSelect: false,
    }]

    await act(async () => {
      trackedRoot(container).render(
        <AskUserQuestionInteractive questions={questions} onSubmit={onSubmit} />,
      )
    })

    expect(container.querySelectorAll("button").length).toBeLessThan(3)
    const input = container.querySelector("input[type=text]") as HTMLInputElement
    await act(async () => {
      setInputValue(input, "freeform")
    })

    const submitBtn = Array.from(container.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "Submit")
    await act(async () => { submitBtn!.click() })

    expect(onSubmit.mock.calls[0]![0]).toEqual({ "Anything?": ["freeform"] })
    container.remove()
  })
})

describe("AskUserQuestionInteractive — onCancel + edges", () => {
  test("onCancel undefined hides Cancel button", async () => {
    const container = document.createElement("div")
    document.body.appendChild(container)
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    await act(async () => {
      trackedRoot(container).render(
        <AskUserQuestionInteractive questions={singleQuestion()} onSubmit={onSubmit} />,
      )
    })

    expect(Array.from(container.querySelectorAll("button")).some((b) => b.textContent?.trim() === "Cancel")).toBe(false)
    container.remove()
  })

  test("onCancel supplied: Cancel button calls it without invoking onSubmit", async () => {
    const container = document.createElement("div")
    document.body.appendChild(container)
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)
    const onCancel = vi.fn(() => undefined)

    await act(async () => {
      trackedRoot(container).render(
        <AskUserQuestionInteractive questions={singleQuestion()} onSubmit={onSubmit} onCancel={onCancel} />,
      )
    })

    const cancelBtn = Array.from(container.querySelectorAll("button"))
      .find((b) => b.textContent?.trim() === "Cancel")
    expect(cancelBtn).toBeDefined()
    await act(async () => { cancelBtn!.click() })

    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onSubmit).toHaveBeenCalledTimes(0)
    container.remove()
  })

  test("questions=[] renders nothing", async () => {
    const container = document.createElement("div")
    document.body.appendChild(container)
    const onSubmit = vi.fn((_a: AskUserQuestionAnswerMap) => undefined)

    await act(async () => {
      trackedRoot(container).render(
        <AskUserQuestionInteractive questions={[]} onSubmit={onSubmit} />,
      )
    })

    expect(container.textContent).toBe("")
    container.remove()
  })
})
