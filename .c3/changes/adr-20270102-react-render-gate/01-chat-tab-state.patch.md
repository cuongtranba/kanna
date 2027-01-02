---
target: c3-112
scope: insert
base: c3-112#n13661@v1:sha256:fc0a2052f62ce9aad4cca3f60b8f9c1b0d7bfdda157ff96dcb4efa09f09c3fe2
---
| Chat tab state | OUT | ChatTabRoot publishes the state of one chat tab through a scoped store, and a component inside the tab reads it with useChatTabStateStore and a selector, so it renders only when the selected slice changes. No component reads the whole state object; the chat header, the session panel, transcript rows and the composer usage meter each select their own slice | c3-102 | src/client/app/ChatPage/ChatTabRoot.tsx |
