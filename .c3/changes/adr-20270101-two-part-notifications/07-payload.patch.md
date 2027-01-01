---
target: c3-244
scope: block
base: c3-244#n16695@v1:sha256:03a15d69061b8c8a90b4490c1ad64c4ee790a7fc9b21e56615798f67f0576d29
---
| PushPayload | OUT | v 1 with kind, title, body, tag, project, chat id, chat title of at most 80 characters and chatUrl; urgency and lifetime come from the NOTIFICATIONS catalogue, and the topic is a hash of the tag so a sleeping device gets only the latest | Never sent to a device that has Kanna in front; repeats of the same chat and kind within 2 seconds are dropped. | src/server/push/push-manager.ts |
