# Loop time budget

Optional `time_budget_minutes` on `setup_loop` (bound: `TIME_BUDGET_MINUTES_BOUND`, `src/shared/run-time.ts`). When it is unset, `setupLoop` (`claude-loop-commands.ts`) takes the project harness's `unattendedTimeBudgetMinutes`; unset there too means no limit.

- The budget rides on the `loop_armed` event and `LoopState.timeBudgetMinutes`. `resume_loop` re-arms with the same budget and a fresh clock.
- The static loop prompt is not edited. Elapsed time is rendered at fire time into the `<loop-state>` block (`composeLoopWakePrompt`, `timeNotice`) and into the first turn.
- Enforcement is an iteration-boundary check, not a timer: `disarmLoopIfOverBudget` runs in `deliverSubagentToMain` and in the wake-recovery path. It emits `loop_disarmed` with reason `time_budget` and appends the card "Loop stopped at its time budget". A worker already running finishes first.
- `LoopCommandDeps.now` is the injected clock.
