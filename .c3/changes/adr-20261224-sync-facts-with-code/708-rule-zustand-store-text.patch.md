---
target: rule-zustand-store
scope: block
base: rule-zustand-store#n17145@v1:sha256:f4987b0b2521426050c0c2a5307760c102f3ed1e0a9334b074ed1913fe818f64
---

All client state in Kanna lives in Zustand stores, and so does every transition of it. Singleton feature state lives under `src/client/stores/<concern>Store.ts` (one concern per file, colocated `<concern>Store.test.ts`); per-instance component state lives in a colocated `<Component>.store.ts` built with `createScopedStore` from `src/client/lib/createScopedStore.tsx`. Stores expose named intent actions (`toggleStackExpanded`, `closeStackPanel`), never updater-shaped passthrough setters. Server-derived truth lives ONLY in the WS-fed stores (`kannaStateStore`, `chatStateStore`, `appSettingsStore` and the other topic stores), written by their socket subscriptions. Raw `useState` outside the frozen allowlist fails the `no-react-usestate` ast-grep CI gate, and state-transition logic written inline in a JSX attribute fails the `no-jsx-inline-state-logic` / `no-jsx-inline-state-updater` gates (all via `bun run lint:usestate`).
