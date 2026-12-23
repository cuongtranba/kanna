---
target: c3-224
scope: block
base: c3-224#n14660@v1:sha256:2c5a7814bfa8c5258761e384db8e6adaf7e5889d18f02ca6be3cba32a5fa41ca
---
| markUsed(id) | IN | Updates lastUsedAt. Disabling or re-enabling a token is a settings write, which the pool reads as token status. | c3-116 | src/server/oauth-pool/oauth-token-pool.ts |
