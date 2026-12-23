import { describe, expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { PaneScopedStore } from "#client/stores/paneScopedStore.ts"

describe("PaneScopedStore setters", () => {
  test("two Provider instances are independent", () => {
    let apiA: ReturnType<typeof PaneScopedStore.useScopedStoreApi> | null = null
    let apiB: ReturnType<typeof PaneScopedStore.useScopedStoreApi> | null = null
    function CaptureA() { apiA = PaneScopedStore.useScopedStoreApi(); return null }
    function CaptureB() { apiB = PaneScopedStore.useScopedStoreApi(); return null }

    renderToStaticMarkup(
      <>
        <PaneScopedStore.Provider init={undefined}><CaptureA /></PaneScopedStore.Provider>
        <PaneScopedStore.Provider init={undefined}><CaptureB /></PaneScopedStore.Provider>
      </>,
    )

    apiA!.getState().setLayoutWidth(640)
    expect(apiA!.getState().layoutWidth).toBe(640)
    expect(apiB!.getState().layoutWidth).toBe(0)
  })
})
