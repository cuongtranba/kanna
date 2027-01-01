---
target: c3-244
scope: insert
base: c3-244#n16696@v1:sha256:1d55cd5181eb79a92fa1a9a729744ddd112a78eaab62e732090151bb98d062ca
---
| In front | IN | setPresence marks a device as in front for one connection, for a lease of 45 seconds that the page renews every 20 seconds while it is visible and focused; any connection in front counts for the device | A page that is frozen, closed or only visible behind another window stops counting, so a locked phone is notified | src/server/push/push-manager.ts |
