---
target: c3-244
scope: block
base: c3-244#n16694@v1:sha256:b47be15f4f17dd2ba4639ebe340ed7b6bd521e060445d04c72b4c71e0a6b9b6e
---
| push.\* WS commands | IN | identifyDevice, subscribe, unsubscribe, test, setProjectMute, setChatMute and setPresence, each acknowledged on the command id; identifyDevice answers active, expired or removed with the VAPID public key | The browser client drops a subscription made with a different VAPID key before subscribing again (src/client/app/pushClient.ts), so a rotated key never strands a device; it subscribes again by itself when the answer is expired or the browser lost its subscription, and forgets its id when the answer is removed. | src/server/ws-router-push.ts |
