---
target: c3-251
scope: block
base: c3-251#n16829@v1:sha256:b51f9bfb25f38df96153d59ca8c5c176c8ec0cfdbd80c352c969e9abc16f5d8d
---
| CloudRuns | IN/OUT | Documented claude commands with the CLI login start, continue and stop a run; the session's transcript is read from api.anthropic.com with the sign-in the CLI stores, which is sent to no other host and never stored, logged or sent to a client; the OAuth pool is never used | c3-224 | src/server/cloud-runs/cloud-runs.ts |
