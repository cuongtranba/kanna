import { withScopedStore } from "#client/lib/createScopedStore.tsx"
import { Check, ChevronLeft } from "lucide-react"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { CARD_GHOST_ACTION, CARD_PRIMARY_ACTION } from "#client/app/ChatPage/detail/cardActions.ts"
import type { AskUserQuestionAnswerMap, AskUserQuestionItem, AskUserQuestionOption } from "#shared/types.ts"
import { cn } from "#client/lib/utils.ts"
import { askUserQuestionKey, effectiveAskUserQuestionAnswers } from "#client/lib/askUserQuestionJson.ts"
import { Button } from "#client/components/ui/button.tsx"
import { AskUserQuestionInteractiveStore } from "#client/components/messages/AskUserQuestionInteractive.store.ts"
import type { TimerPort } from "#client/ports/index.ts"
import { timerAdapter } from "#client/adapters/index.ts"

const EMPTY_SELECTION: readonly string[] = []

function QuestionCard({
  question,
  header,
  currentIndex,
  totalQuestions,
  onBack,
  children,
  actions,
}: {
  question: string
  header?: string
  currentIndex: number
  totalQuestions: number
  onBack?: () => void
  children: React.ReactNode
  actions: React.ReactNode
}) {
  const showBackButton = onBack && currentIndex > 0
  const hasMeta = showBackButton || totalQuestions > 1 || Boolean(header)
  let backOrProgress: React.ReactNode
  if (showBackButton) {
    backOrProgress = (
      <button
        type="button"
        aria-label="Previous question"
        onClick={onBack}
        className="flex items-center rounded-md text-muted-foreground transition-opacity hover:opacity-60 focus-visible:outline-2 focus-visible:outline-brand"
      >
        <ChevronLeft className="h-4 w-4 -ml-0.5" strokeWidth={3} />
      </button>
    )
  } else if (totalQuestions > 1) {
    backOrProgress = (
      <span className="text-xs font-semibold tracking-wide text-muted-foreground whitespace-nowrap">{currentIndex + 1} of {totalQuestions}</span>
    )
  } else {
    backOrProgress = null
  }

  return (
    <div className="my-[18px] w-full overflow-hidden rounded-[14px] border border-box-line bg-background">
      <div className="relative">
        <div className="px-[17px] pt-[17px] pb-3">
          {hasMeta && (
            <div className="flex flex-row items-center gap-2 mb-1">
              {backOrProgress}
              {header ? (
                <span className="text-xs font-semibold tracking-wide text-muted-foreground text-pretty">{header}</span>
              ) : null}
            </div>
          )}
          <h3 className="text-15 font-semibold text-foreground text-pretty">{question}</h3>
        </div>
        {totalQuestions > 1 && (
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-border">
            <div
              className="h-full bg-muted-foreground/40"
              style={{ width: `${(currentIndex / (totalQuestions)) * 100}%` }}
            />
          </div>
        )}
      </div>
      {children}
      <div className="flex flex-wrap items-center gap-[9px] border-t border-border p-[17px] max-roomy:p-3">{actions}</div>
    </div>
  )
}

function OptionContent({ label, description }: { label: string; description?: string }) {
  return (
    <>
      <span className="text-15 text-foreground">{label}</span>
      {description && (
        <p className="mt-0.5 text-13 text-muted-foreground">{description}</p>
      )}
    </>
  )
}

function Checkbox({
  selected,
  multiSelect,
  onClick
}: {
  selected: boolean
  multiSelect?: boolean
  onClick?: () => void
}) {
  const className = cn(
    "flex-shrink-0 w-5 h-5 border-1 flex items-center justify-center",
    multiSelect ? "rounded" : "rounded-full",
    selected
      ? "border-transparent bg-primary"
      : "border-input bg-background",
    onClick && selected && "cursor-pointer"
  )
  const content = selected ? <Check strokeWidth={3} className="translate-y-[0.5px] h-3 w-3 text-primary-foreground" /> : null
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={className}>
        {content}
      </button>
    )
  }
  return <div aria-hidden className={className}>{content}</div>
}

function OptionRow({
  option,
  selected,
  multiSelect,
  onClick,
}: {
  option: AskUserQuestionOption
  selected: boolean
  multiSelect?: boolean
  onClick?: () => void
}) {
  const baseClasses = "w-full border-t border-border bg-background px-[17px] py-3 text-left"

  if (onClick) {
    return (
      <button
        onClick={onClick}
        type="button"
        aria-pressed={selected}
        className={cn(baseClasses, "cursor-pointer transition-colors hover:bg-row-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand")}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            <OptionContent label={option.label} description={option.description} />
          </div>
          <Checkbox selected={selected} multiSelect={multiSelect} />
        </div>
      </button>
    )
  }

  return (
    <div className={baseClasses}>
      <OptionContent label={option.label} description={option.description} />
    </div>
  )
}

interface AskUserQuestionInteractivePorts {
  timer?: TimerPort
}

export interface AskUserQuestionInteractiveProps {
  questions: AskUserQuestionItem[]
  onSubmit: (answers: AskUserQuestionAnswerMap) => void
  onCancel?: () => void
  submitPending?: boolean
  cancelPending?: boolean
  ports?: AskUserQuestionInteractivePorts
}

function AskUserQuestionInteractiveInner(
  { questions, onSubmit, onCancel, submitPending = false, cancelPending = false, ports = {} }: AskUserQuestionInteractiveProps,
): React.ReactElement | null {
  const responding = submitPending || cancelPending
  const timer = ports.timer ?? timerAdapter
  const currentIndex = AskUserQuestionInteractiveStore.useScopedStore((s) => s.currentIndex)
  const selections = AskUserQuestionInteractiveStore.useScopedStore((s) => s.selections)
  const customInputs = AskUserQuestionInteractiveStore.useScopedStore((s) => s.customInputs)
  const setCurrentIndex = AskUserQuestionInteractiveStore.useScopedStore((s) => s.setCurrentIndex)
  const toggleSelection = AskUserQuestionInteractiveStore.useScopedStore((s) => s.toggleSelection)
  const selectOnly = AskUserQuestionInteractiveStore.useScopedStore((s) => s.selectOnly)
  const clearSelection = AskUserQuestionInteractiveStore.useScopedStore((s) => s.clearSelection)
  const setCustomInputs = AskUserQuestionInteractiveStore.useScopedStore((s) => s.setCustomInputs)

  if (questions.length === 0) return null

  const getEffectiveAnswers = (question: AskUserQuestionItem) => {
    const key = askUserQuestionKey(question)
    return effectiveAskUserQuestionAnswers(question, selections[key] ?? EMPTY_SELECTION, customInputs[key])
  }

  const getSelectedOptions = (question: AskUserQuestionItem) =>
    selections[askUserQuestionKey(question)] ?? EMPTY_SELECTION

  const handleOptionSelect = (question: AskUserQuestionItem, label: string) => {
    const key = askUserQuestionKey(question)
    if (question.multiSelect) {
      toggleSelection(key, label)
    } else {
      selectOnly(key, label)
      setCustomInputs({ ...customInputs, [key]: "" })
      if (currentIndex < questions.length - 1) {
        timer.setTimeout(() => setCurrentIndex(currentIndex + 1), 150)
      }
    }
  }

  const handleCustomInputChange = (question: AskUserQuestionItem, value: string) => {
    const key = askUserQuestionKey(question)
    setCustomInputs({ ...customInputs, [key]: value })
    if (value && !question.multiSelect) {
      clearSelection(key)
    }
  }

  const clearCustomInput = (question: AskUserQuestionItem) => {
    const key = askUserQuestionKey(question)
    if (question.multiSelect && customInputs[key]) {
      setCustomInputs({ ...customInputs, [key]: "" })
    }
  }

  const allQuestionsAnswered = questions.every(
    (q) => getEffectiveAnswers(q).length > 0,
  )
  const currentQuestion = questions[Math.min(currentIndex, questions.length - 1)]!
  const isLastQuestion = currentIndex >= questions.length - 1
  const currentHasAnswer = getEffectiveAnswers(currentQuestion).length > 0

  const handleNext = () => {
    if (currentIndex < questions.length - 1) setCurrentIndex(currentIndex + 1)
  }

  const handleBack = () => {
    if (currentIndex > 0) setCurrentIndex(currentIndex - 1)
  }

  const handleSubmit = () => {
    if (!allQuestionsAnswered) return
    const finalAnswers: AskUserQuestionAnswerMap = {}
    for (const q of questions) {
      const key = askUserQuestionKey(q)
      finalAnswers[key] = getEffectiveAnswers(q)
    }
    onSubmit(finalAnswers)
  }

  const handleCustomInputEnter = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return
    if (!currentHasAnswer) return
    event.preventDefault()
    if (isLastQuestion) {
      handleSubmit()
      return
    }
    handleNext()
  }

  const selectedOptions = getSelectedOptions(currentQuestion)
  const customInput = customInputs[askUserQuestionKey(currentQuestion)] || ""

  const actions = (
    <>
      {!isLastQuestion && currentHasAnswer && (currentQuestion.multiSelect || Boolean(customInput)) && (
        <Button variant="none" size="none" onClick={handleNext} className={CARD_PRIMARY_ACTION}>Next</Button>
      )}
      {isLastQuestion && (
        <Button
          variant="none"
          size="none"
          onClick={handleSubmit}
          pending={submitPending}
          disabled={!allQuestionsAnswered || responding}
          className={cn(CARD_PRIMARY_ACTION, !allQuestionsAnswered && "cursor-not-allowed")}
        >
          {submitPending ? null : <WorkspaceIcon name="done" />}
          Submit
        </Button>
      )}
      {onCancel ? (
        <Button variant="none" size="none" className={CARD_GHOST_ACTION} pending={cancelPending} disabled={submitPending} onClick={onCancel}>
          {cancelPending ? null : <WorkspaceIcon name="close" />}
          Cancel
        </Button>
      ) : null}
    </>
  )

  return (
    <QuestionCard
      question={currentQuestion.question}
      header={currentQuestion.header}
      currentIndex={currentIndex}
      totalQuestions={questions.length}
      onBack={currentIndex > 0 ? handleBack : undefined}
      actions={actions}
    >
      {currentQuestion.options?.map((option) => (
        <OptionRow
          key={option.label}
          option={option}
          selected={selectedOptions.includes(option.label)}
          multiSelect={currentQuestion.multiSelect}
          onClick={() => handleOptionSelect(currentQuestion, option.label)}
        />
      ))}
      <div className="border-t border-border bg-background">
        <div className="flex items-center justify-between gap-3 pr-[17px]">
          <input
            type="text"
            value={customInput}
            onChange={(e) => handleCustomInputChange(currentQuestion, e.target.value)}
            onKeyDown={handleCustomInputEnter}
            placeholder="Other..."
            className="min-h-[52px] min-w-0 flex-1 rounded-md bg-transparent px-[17px] text-15 text-foreground outline-none placeholder:text-placeholder focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          />
          <Checkbox
            selected={Boolean(customInput)}
            multiSelect={currentQuestion.multiSelect}
            onClick={currentQuestion.multiSelect && customInput ? () => clearCustomInput(currentQuestion) : undefined}
          />
        </div>
      </div>
    </QuestionCard>
  )
}

export const AskUserQuestionInteractive = withScopedStore(AskUserQuestionInteractiveStore, AskUserQuestionInteractiveInner)
