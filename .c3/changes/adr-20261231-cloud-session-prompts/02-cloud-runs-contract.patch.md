---
target: c3-251
scope: block
base: c3-251#n16912@v1:sha256:54205a69fe3931460f93e53b7efce515923a366be759ac54c8fa139e63beb614
---
| CloudRuns | IN/OUT | Documented claude commands with the CLI login start, continue and stop a run; the session's transcript and its permission prompts are read from api.anthropic.com, and a verdict on a prompt is posted there, with the sign-in the CLI stores, which is sent to no other host and never stored, logged or sent to a client; the OAuth pool is never used | c3-224 | src/server/cloud-runs/cloud-runs.ts |
