---
target: c3-110
scope: insert
base: c3-110#n13507@v1:sha256:cf21e3160cee70b5afe0bcf6cf12af1e915598f6d2ec1cb6971bf895d555d0fa
---
| Device presence | OUT | usePushPresence reports push.setPresence on connect and on every visibility or focus change, renews it every 20 seconds while in front, and closes the device notification of the page that is open; pushDeviceListener tells the user when their device could not subscribe again and offers Turn on again | c3-101, c3-244 | src/client/app/usePushPresence.ts |
