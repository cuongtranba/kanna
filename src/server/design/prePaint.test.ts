import { describe, expect, test } from "vite-plus/test"
import { join } from "node:path"
import { resolveEffectiveScaleStep, resolveTypographyVars } from "#shared/design/typography.ts"
import type { JsonValue } from "#shared/json.ts"


const HTML_PATH = join(import.meta.dirname, "../../..", "index.html")
const html = await Bun.file(HTML_PATH).text()

function extractBlockingScript(source: string): string {
  const match = /<script>([\s\S]*?)<\/script>/.exec(source)
  if (!match) throw new Error("expected a plain <script> block (no type attribute) in index.html")
  return match[1]
}

const scriptBody = extractBlockingScript(html)

interface StyleStub {
  props: Record<string, string>
  colorScheme: string
  setProperty(prop: string, value: string): void
}

function makeStyleStub(): StyleStub {
  return {
    props: { "--kanna-font-scale": "1" },
    colorScheme: "",
    setProperty(prop, value) {
      this.props[prop] = value
    },
  }
}

interface FakeDocumentElement {
  classList: { toggle(name: string, force: boolean): void }
  style: StyleStub
}

interface FakeDocument {
  documentElement: FakeDocumentElement
  querySelector(selector: string): null
}

interface FakeWindow {
  matchMedia(query: string): { matches: boolean }
}

interface FakeLocalStorage {
  getItem(key: string): string | null
}

function runPrePaintScript(storedValue: string | null): Record<string, string> {
  const style = makeStyleStub()
  const documentElement: FakeDocumentElement = { classList: { toggle: () => {} }, style }
  const document: FakeDocument = { documentElement, querySelector: () => null }
  const window: FakeWindow = { matchMedia: () => ({ matches: false }) }
  const localStorage: FakeLocalStorage = { getItem: () => storedValue }

  const runner = new Function("window", "document", "localStorage", scriptBody)
  runner(window, document, localStorage)

  return style.props
}

function oracle(deviceOverride: JsonValue | undefined, serverDefault: JsonValue | undefined): Record<string, string> {
  return resolveTypographyVars({ scale: resolveEffectiveScaleStep(deviceOverride, serverDefault) })
}

function envelope(state: Record<string, unknown>, version = 2): string {
  return JSON.stringify({ state, version })
}

describe("index.html pre-paint script — --kanna-font-scale (P6)", () => {
  test("no blob in localStorage leaves the document at the CSS default", () => {
    const result = runPrePaintScript(null)
    expect(result).toEqual(oracle(undefined, undefined))
  })

  test("malformed JSON leaves the document at the CSS default", () => {
    const result = runPrePaintScript("{not json")
    expect(result).toEqual(oracle(undefined, undefined))
  })

  test("version-1 blob with no typography keys leaves the document at the CSS default", () => {
    const result = runPrePaintScript(envelope({ autoResumeOnRateLimit: true }, 1))
    expect(result).toEqual(oracle(undefined, undefined))
  })

  test("device override only is applied", () => {
    const result = runPrePaintScript(envelope({ typographyOverride: "xl" }))
    expect(result).toEqual(oracle("xl", undefined))
    expect(result["--kanna-font-scale"]).toBe("1.25")
  })

  test("server default cache only is applied", () => {
    const result = runPrePaintScript(envelope({ typographyServerDefaultCache: "sm" }))
    expect(result).toEqual(oracle(undefined, "sm"))
    expect(result["--kanna-font-scale"]).toBe("0.875")
  })

  test("override wins over cache when both are present", () => {
    const result = runPrePaintScript(envelope({ typographyOverride: "xxl", typographyServerDefaultCache: "sm" }))
    expect(result).toEqual(oracle("xxl", "sm"))
    expect(result["--kanna-font-scale"]).toBe("1.5")
  })

  test("a garbage step value falls back to the CSS default", () => {
    const result = runPrePaintScript(envelope({ typographyOverride: "not-a-real-step" }))
    expect(result).toEqual(oracle("not-a-real-step", undefined))
    expect(result["--kanna-font-scale"]).toBe("1")
  })

  test("an invalid override falls through to a valid cache, not the CSS default", () => {
    const result = runPrePaintScript(
      envelope({ typographyOverride: "not-a-real-step", typographyServerDefaultCache: "lg" }),
    )
    expect(result).toEqual(oracle("not-a-real-step", "lg"))
    expect(result["--kanna-font-scale"]).toBe("1.125")
  })

  type InputClass = readonly [label: string, value: JsonValue | undefined]
  const VALID: InputClass = ["valid step", "lg"]
  const INVALID: InputClass = ["invalid non-empty string", "not-a-real-step"]
  const OTHER_INVALID: readonly InputClass[] = [
    ["empty string", ""],
    ["null", null],
    ["undefined", undefined],
    ["non-string garbage", 42],
    ["array whose String() is a valid step", ["xxl"]],
  ]

  const PAIRS: readonly { override: InputClass; cache: InputClass }[] = [
    { override: VALID, cache: VALID },
    { override: VALID, cache: INVALID },
    { override: INVALID, cache: VALID },
    { override: INVALID, cache: INVALID },
    ...OTHER_INVALID.flatMap((other) => [
      { override: other, cache: VALID },
      { override: INVALID, cache: other },
    ]),
  ]

  test.each(PAIRS)("override=$override.0, cache=$cache.0 matches the pure oracle", ({ override: [, override], cache: [, cache] }) => {
    const result = runPrePaintScript(envelope({ typographyOverride: override, typographyServerDefaultCache: cache }))
    expect(result).toEqual(oracle(override, cache))
  })
})
