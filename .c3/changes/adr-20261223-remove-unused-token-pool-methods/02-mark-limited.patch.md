---
target: c3-224
scope: block
base: c3-224#n14658@v1:sha256:8f96732fff6022fbd4ab4a30f135fe52bcc77e15a07ead96690ca0e66c69a8fc
---
| markLimited(id, resetAt) | IN | Marks token limited until resetAt; clears the local owner set. The caller needs no prior step. Rotation calls it once per dedupe window, for the first chat whose turn reports the limit; the other owners are not notified. | c3-210 | src/server/oauth-pool/oauth-token-pool.ts |
