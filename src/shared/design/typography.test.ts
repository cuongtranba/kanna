import { describe, expect, test } from "vite-plus/test"
import {
  FONT_SCALE_MULTIPLIERS,
  FONT_SCALE_STEPS,
  isFontScaleStep,
  resolveEffectiveScaleStep,
  resolveFontScale,
  resolveTypographyVars,
} from "#shared/design/typography.ts"

describe("FONT_SCALE_STEPS / FONT_SCALE_MULTIPLIERS", () => {
  test("steps list is the five documented steps in order", () => {
    expect(FONT_SCALE_STEPS).toEqual(["sm", "md", "lg", "xl", "xxl"])
  })

  test("multipliers match the documented table", () => {
    expect(FONT_SCALE_MULTIPLIERS).toEqual({
      sm: 0.875,
      md: 1,
      lg: 1.125,
      xl: 1.25,
      xxl: 1.5,
    })
  })
})

describe("isFontScaleStep", () => {
  test("recognizes all five valid steps", () => {
    for (const step of FONT_SCALE_STEPS) {
      expect(isFontScaleStep(step)).toBe(true)
    }
  })

  test.each([undefined, null, "", "MD", "huge", 0, Number.NaN, {}, [], "SM", "medium"].map((c) => [c]))(
    "rejects garbage input %o",
    (value) => {
      expect(isFontScaleStep(value)).toBe(false)
    },
  )
})

describe("resolveFontScale", () => {
  test.each(Object.entries(FONT_SCALE_MULTIPLIERS))(
    "maps step %s to its documented multiplier",
    (step, multiplier) => {
      expect(resolveFontScale(step)).toBe(multiplier)
    },
  )

  test.each([undefined, null, "", "MD", "huge", 0, Number.NaN, {}, []].map((c) => [c]))(
    "total: garbage input %o resolves to the md multiplier (1)",
    (value) => {
      expect(resolveFontScale(value)).toBe(1)
    },
  )
})

describe("resolveEffectiveScaleStep — pure precedence: deviceOverride ?? serverDefault ?? md", () => {
  test("both set: device override wins", () => {
    expect(resolveEffectiveScaleStep("xxl", "lg")).toBe("xxl")
  })

  test("only device override set", () => {
    expect(resolveEffectiveScaleStep("lg", undefined)).toBe("lg")
  })

  test("only server default set", () => {
    expect(resolveEffectiveScaleStep(undefined, "xl")).toBe("xl")
  })

  test("neither set falls back to md", () => {
    expect(resolveEffectiveScaleStep(undefined, undefined)).toBe("md")
  })

  test("neither set (null) falls back to md", () => {
    expect(resolveEffectiveScaleStep(null, null)).toBe("md")
  })

  test("garbage device override + valid server default: server wins (garbage is not an override)", () => {
    expect(resolveEffectiveScaleStep("huge", "lg")).toBe("lg")
  })

  test("garbage device override + no server default falls back to md", () => {
    expect(resolveEffectiveScaleStep("huge", undefined)).toBe("md")
  })

  test("garbage device override + garbage server default falls back to md", () => {
    expect(resolveEffectiveScaleStep("huge", "also-garbage")).toBe("md")
  })
})

describe("resolveTypographyVars — returns a MAP of CSS custom properties", () => {
  test("undefined preference returns the md-scale map", () => {
    expect(resolveTypographyVars(undefined)).toEqual({ "--kanna-font-scale": "1" })
  })

  test("lg preference deep-equals the documented map", () => {
    expect(resolveTypographyVars({ scale: "lg" })).toEqual({ "--kanna-font-scale": "1.125" })
  })
})
