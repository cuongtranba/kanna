import { useLayoutEffect, type ReactNode } from "react"
import { createScopedStore } from "#client/lib/createScopedStore.tsx"

export interface SelectableValue<TValue extends object> {
  Provider: (props: { value: TValue; children: ReactNode }) => ReactNode
  useSelected: <TSelected>(selector: (value: TValue) => TSelected) => TSelected
}

export function createSelectableValue<TValue extends object>(displayName: string): SelectableValue<TValue> {
  const Holder = createScopedStore<TValue, TValue>(displayName, (init) => () => init)

  function Publish({ value }: { value: TValue }) {
    const store = Holder.useScopedStoreApi()
    useLayoutEffect(() => {
      store.setState(value, true)
    }, [store, value])
    return null
  }

  function Provider({ value, children }: { value: TValue; children: ReactNode }) {
    return (
      <Holder.Provider init={value}>
        <Publish value={value} />
        {children}
      </Holder.Provider>
    )
  }

  return { Provider, useSelected: Holder.useScopedStore }
}
