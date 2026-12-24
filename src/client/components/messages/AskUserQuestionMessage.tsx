import { useCallback } from "react"
import { MessageCircleQuestion } from "lucide-react"
import type { HydratedToolCall, AskUserQuestionItem, AskUserQuestionAnswerMap } from "#shared/types.ts"
import { isDecisionNoLongerPending, toError } from "#shared/errors.ts"
import { cn } from "#client/lib/utils.ts"
import { askUserQuestionAnswerFor, askUserQuestionKey } from "#client/lib/askUserQuestionJson.ts"
import { useTranscriptRenderOptions } from "#client/components/messages/render-context.tsx"
import { AskUserQuestionInteractive } from "#client/components/messages/AskUserQuestionInteractive.tsx"
import { AskUserQuestionMessageStore } from "#client/components/messages/AskUserQuestionMessage.store.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { Spinner } from "#client/components/ui/spinner.tsx"

interface Props {
  message: Extract<HydratedToolCall, { toolKind: "ask_user_question" }>
  onSubmit: (toolUseId: string, questions: AskUserQuestionItem[], answers: AskUserQuestionAnswerMap) => void | Promise<void>
  isLatest: boolean
}

function parseAnswersFromResult(
  result: Extract<HydratedToolCall, { toolKind: "ask_user_question" }>["result"]
): AskUserQuestionAnswerMap | undefined {
  return result?.answers
}

function QuestionSummaryCard({
  questions,
  statusLabel,
  testId,
}: {
  questions: AskUserQuestionItem[]
  statusLabel: string
  testId?: string
}) {
  return (
    <div className="w-full flow-root" data-testid={testId}>
      <div className="my-[18px] overflow-hidden rounded-[14px] border border-box-line bg-background">
        <div className="flex flex-row items-center justify-between gap-3 border-b border-border px-[17px] py-3 text-sm font-semibold">
          <p>Question{questions.length !== 1 ? "s" : ""}</p>
          <p className="font-normal text-muted-foreground">{statusLabel}</p>
        </div>
        {questions.map((question, index) => (
          <div
            key={askUserQuestionKey(question)}
            className={cn(
              "flex w-full items-start justify-between gap-3 bg-background px-[17px] py-3",
              index < questions.length - 1 && "border-b border-border",
            )}
          >
            <div className="flex-1 min-w-0">
              {question.header && (
                <div className="text-xs font-semibold tracking-wide text-muted-foreground text-pretty">{question.header}</div>
              )}
              <div className="text-15 text-pretty">{question.question}</div>
            </div>
            <div className="max-w-[50%] text-right text-xs text-muted-foreground text-pretty">
              {question.options?.map((option) => option.label).join(", ") || "Freeform response"}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function answerHeading(isDiscarded: boolean, answeredElsewhere: boolean, isComplete: boolean): string {
  if (isDiscarded) return "Discarded"
  if (!answeredElsewhere) return "Answers"
  return isComplete ? "Already answered" : "No longer waiting"
}

function AskUserQuestionMessageInner({ message, onSubmit, isLatest }: Props) {
  const renderOptions = useTranscriptRenderOptions()
  const questions = message.input.questions
  const isComplete = Boolean(message.result)
  const savedAnswers = parseAnswersFromResult(message.result)
  const isDiscarded = message.result?.discarded === true

  const submittedAnswers = AskUserQuestionMessageStore.useScopedStore((s) => s.submittedAnswers)
  const isSubmitted = AskUserQuestionMessageStore.useScopedStore((s) => s.isSubmitted)
  const markSubmitted = AskUserQuestionMessageStore.useScopedStore((s) => s.markSubmitted)
  const markSubmitFailed = AskUserQuestionMessageStore.useScopedStore((s) => s.markSubmitFailed)
  const submitError = AskUserQuestionMessageStore.useScopedStore((s) => s.submitError)
  const answeredElsewhere = AskUserQuestionMessageStore.useScopedStore((s) => s.answeredElsewhere)
  const markAnsweredElsewhere = AskUserQuestionMessageStore.useScopedStore((s) => s.markAnsweredElsewhere)

  const submitKey = pendingActionKey("askUserQuestion.submit", message.toolId)
  const submitPending = usePendingAction(submitKey)

  const handleSubmit = useCallback((finalAnswers: AskUserQuestionAnswerMap) => {
    markSubmitted(finalAnswers)
    runPendingAction(submitKey, async () => {
      try {
        await onSubmit(message.toolId, questions, finalAnswers)
      } catch (error) {
        const failure = toError(error)
        if (isDecisionNoLongerPending(failure)) markAnsweredElsewhere()
        else markSubmitFailed(failure.message)
      }
    })
  }, [markSubmitted, markSubmitFailed, markAnsweredElsewhere, onSubmit, message.toolId, questions, submitKey])

  if (isSubmitted || isComplete) {
    const displayAnswers = savedAnswers || submittedAnswers || {}

    return (
      <div className="w-full flow-root" aria-busy={submitPending || undefined}>
        <div className="my-[18px] overflow-hidden rounded-[14px] border border-box-line bg-background">
          <div className="flex flex-row items-center justify-between gap-3 border-b border-border px-[17px] py-3 text-sm font-semibold">
            <p>Question{questions.length !== 1 ? "s" : ""}</p>
            <p className="flex items-center gap-1.5 font-normal text-muted-foreground">
              {submitPending ? <Spinner /> : null}
              {answerHeading(isDiscarded, answeredElsewhere, isComplete)}
            </p>
          </div>
          {answeredElsewhere && !isComplete ? (
            <p className="bg-background px-[17px] py-3 text-sm text-muted-foreground text-pretty">Your answer was not sent. This question was answered elsewhere or stopped waiting.</p>
          ) : questions.map((question, index) => {
            const answerValue = askUserQuestionAnswerFor(question, displayAnswers)
            const isLast = index === questions.length - 1
            const selectedDescriptions = question.options
              ? answerValue
                .map((label) => question.options?.find((option) => option.label === label)?.description)
                .filter((value): value is string => Boolean(value))
              : []

            return (
              <div
                key={askUserQuestionKey(question)}
                className={cn(
                  "flex w-full items-start justify-between gap-3 bg-background px-[17px] py-3",
                  !isLast && "border-b border-border"
                )}
              >
                <div className="flex-1 min-w-0">
                  {question.header && (
                    <div className="text-xs font-semibold tracking-wide text-muted-foreground text-pretty">{question.header}</div>
                  )}
                  <div className="text-15 text-pretty">{question.question}</div>
                </div>
                <div className="max-w-[50%] text-right">
                  {answerValue.length > 0 ? (
                    <>
                      <div className="text-sm font-medium text-pretty">{answerValue.join(", ")}</div>
                      {selectedDescriptions.length > 0 && (
                        <div className="text-xs text-muted-foreground mt-0.5 text-pretty">{selectedDescriptions.join(" · ")}</div>
                      )}
                    </>
                  ) : (
                    <div className="text-sm font-medium italic">
                      {isDiscarded ? "Discarded" : "No response"}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  if (renderOptions.readonly) {
    return <QuestionSummaryCard questions={questions} statusLabel="Awaiting response" />
  }

  if (!isLatest) {
    return (
      <div className="w-full py-2">
        <div className="flex items-center gap-2">
          <MessageCircleQuestion className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">Questions pending (newer question active)</span>
        </div>
      </div>
    )
  }

  if (renderOptions.askUserQuestionSurface === "footer") {
    return (
      <QuestionSummaryCard
        questions={questions}
        statusLabel="Answer below"
        testId={`ask-user-question-moved:${message.toolId}`}
      />
    )
  }

  return (
    <div className="w-full flow-root">
      {submitError ? (
        <div
          className="mt-[18px] rounded-[14px] border border-destructive/20 bg-destructive/5 px-[17px] py-3 text-sm text-destructive whitespace-pre-wrap"
          data-testid={`ask-user-question-error:${message.toolId}`}
        >
          {submitError}
        </div>
      ) : null}
      <AskUserQuestionInteractive
        questions={questions}
        onSubmit={handleSubmit}
      />
    </div>
  )
}

export function AskUserQuestionMessage({ message, onSubmit, isLatest }: Props) {
  const savedAnswers = parseAnswersFromResult(message.result) ?? null
  const isComplete = Boolean(message.result)
  return (
    <AskUserQuestionMessageStore.Provider key={message.toolId} init={{ savedAnswers, isComplete }}>
      <AskUserQuestionMessageInner message={message} onSubmit={onSubmit} isLatest={isLatest} />
    </AskUserQuestionMessageStore.Provider>
  )
}
