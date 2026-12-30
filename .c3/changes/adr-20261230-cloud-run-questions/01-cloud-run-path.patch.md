---
target: c3-251
scope: block
base: c3-251#n16874@v1:sha256:33d7e898740cd6a679f1945990d666685a0896cb7f4c8f1da4180eab93b901c7
---
| Alternate — cloud run | A task branch is pushed, claude --cloud starts the session from a clean worktree and exits, git ls-remote polls the branch, and the trailers of the last commit end the turn once the session has written its closing message; meanwhile the session's transcript is read from Claude every five seconds and each message and tool call is added to the chat once, and a refusal to show it is said once and leaves the branch watch alone. A question trailer in that commit is asked in the chat like any AskUserQuestion, stays open across a restart, and its answer continues the same session; a cron run is told not to ask | c3-210 |
