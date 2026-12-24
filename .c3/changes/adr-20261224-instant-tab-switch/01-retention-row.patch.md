---
target: c3-104
scope: block
base: c3-104#n12777@v1:sha256:bc989d84d4a71a917d5d5746902c94c32c72e9d846b8d771b7d28a7c584bf699
---
| Tab retention | OUT | Backgrounded tabs stay mounted — active always, terminals uncapped, the rest by recency to a cap — hidden with visibility:hidden plus inert, never display:none. Page and board tabs are unloaded while hidden and take no slot. Tabs not visited since the page loaded are mounted ahead only up to a smaller preload cap, so opening a large workspace does not fetch every session | c3-118 | src/client/components/panes/paneRetention.ts |
