---
target: c3-224
scope: block
base: c3-224#n14664@v1:sha256:c6764cc8ec3235cd9201a38c4028af409e78e58dbdb3829a667105b390520987
---
| hasAnyToken / hasUsable / earliestUnlimit | OUT | Read-only probes for spawn-gate, schedule, and refusal logic. hasUsable honors the same cap-aware eligibility predicate as pickActive (TOCTOU closed). | c3-210 | src/server/oauth-pool/oauth-token-pool.ts |
