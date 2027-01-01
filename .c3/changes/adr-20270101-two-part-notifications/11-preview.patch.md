---
target: c3-244
scope: block
base: c3-244#n16698@v1:sha256:aa310cbda14035b3c46dd668dab5277feb97fcb0fcdf3c315b63c62b827a269c
---
| Inbox preview | OUT | A handler with pushPreview true puts the latest inbound preview, cut to 140 characters, in PushPayload.body; otherwise body is the headline of the kind and pushPreview defaults false | Message text leaves the machine only with pushPreview on | src/server/push/push-manager.ts |
