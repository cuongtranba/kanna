# Resuming a turn that a restart cut off

A deploy, a package-update restart or a crash stops the server while turns are running.
Before this existed the turn simply ended as `interrupted` and the user had to type
"resume" in every affected chat. `src/server/restart-resume.ts` now queues that message
for them, and the existing boot recovery starts it.

## The two paths

| Server stopped by | Detected | Where |
| --- | --- | --- |
| A signal (`SIGTERM`, `SIGINT`, `SIGHUP`) or an update restart | At shutdown, in the `settle` phase | `stopTurnsForShutdown`, called from `server.ts` |
| A crash, `SIGKILL` or power loss | At the next boot | `queueResumeForCrashedTurns`, called from `scheduled-work-rehydrate.ts` |

Both end in the same act: `store.enqueueMessage(chatId, { content: RESTART_RESUME_PROMPT })`.
A queued message is durable, and `recoverQueuedMessages` already starts every queued
message at boot, so nothing else is needed to restart the chat. The turn resumes the
chat's own provider session, so the model keeps its context.

`stopTurnsForShutdown` queues the message BEFORE it cancels the turn, so a supervisor
that kills the process part-way through the shutdown still leaves the message behind.
The cancel cannot start it early: `placement.beginShutdown()` has closed the run
scheduler, so `runs.startNext` admits nothing.

The crash path reads `EventStore.listUnfinishedTurns()`: chats whose timing state is still
`running`, which means a `turn_started` with no `turn_finished`, `turn_failed` or
`turn_cancelled` after it. A graceful shutdown records `turn_cancelled`, which is why it
needs its own path.

## What is not resumed

- A `cron` turn. `reconcileCronRunsAtBoot` marks the run `orphaned`; the next fire runs it.
- A chat with an armed loop. `recoverArmedLoopWakes` re-fires the wake with a cleared
  context, and it only does so while the queue is empty, so a queued resume would block it.
- A chat that already holds a queued message. That message wakes the chat on boot.
- A chat whose cloud run is `working`. `resumeCloudTurns` owns it.
- On the crash path only, a chat silent for longer than `RESTART_RESUME_WINDOW_MS` (6 h).
  Event logs written before this feature can hold old unfinished turns, and a boot must not
  wake all of them.

## Facts to keep

- The resume message keeps the interrupted turn's `runOrigin`
  (`ChatTimingState.runningTurnOrigin`, set from `turn_started.runConfig`), so a turn the
  user typed keeps a typed run's slot priority.
- A second boot before the resume starts does not queue twice: the queue is no longer empty.
- A turn killed between its prompt being accepted and `recordTurnStarted` is not seen by
  either path. A message that came from the queue is still there (released on commit); a
  message sent directly is lost. This is the same residual window the queue section accepts.
- Counter `kanna.turn.resumed_after_restart`, attribute `cause` = `shutdown` or `crash`.
