---
target: c3-244
scope: block
base: c3-244#n16682@v1:sha256:98eee3fd6423b4f3085b2762e8d3e3725ffe11778b76c460604e6310b773e6e2
---
| Boundary | Owns subscriptions, project and chat mutes, in-front suppression, transition detection and Web Push delivery, the device part of a notification. The in-app part belongs to c3-110. Words, urgency and lifetime come from src/shared/notifications.ts, which both parts read. It does not own chat status; it reads the derived status the read models already compute. |
