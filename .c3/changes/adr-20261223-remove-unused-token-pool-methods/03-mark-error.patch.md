---
target: c3-224
scope: block
base: c3-224#n14659@v1:sha256:5e26ed10d32aa7d6253a30a2df512038ed791ddbee452fd89795212c675efedf
---
| markError(id, message) | IN | Marks token errored (401); clears the local owner set, so a token restored in settings does not count the chats that held it before. Called on the same terms as markLimited. | c3-210 | src/server/oauth-pool/oauth-token-pool.ts |
