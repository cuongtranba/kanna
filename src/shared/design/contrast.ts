export type Oklch = { l: number; c: number; h: number }

function oklchToLinearSrgb(oklch: Oklch): [number, number, number] {
  const hRad = (oklch.h * Math.PI) / 180
  const a = oklch.c * Math.cos(hRad)
  const b = oklch.c * Math.sin(hRad)

  const lms_l = oklch.l + 0.3963377774 * a + 0.2158037573 * b
  const lms_m = oklch.l - 0.1055613458 * a - 0.0638541728 * b
  const lms_s = oklch.l - 0.0894841775 * a - 1.291485548 * b

  const l3 = lms_l ** 3
  const m3 = lms_m ** 3
  const s3 = lms_s ** 3

  const r = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3
  const g = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3
  const blue = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3

  return [r, g, blue]
}

function wcagLuminance(r: number, g: number, b: number): number {
  return (
    0.2126 * Math.max(0, Math.min(1, r)) +
    0.7152 * Math.max(0, Math.min(1, g)) +
    0.0722 * Math.max(0, Math.min(1, b))
  )
}

export function oklchLuminance(oklch: Oklch): number {
  const [r, g, b] = oklchToLinearSrgb(oklch)
  return wcagLuminance(r, g, b)
}

export function compositeOver(fg: Oklch, bg: Oklch, alpha: number): number {
  const [fr, fg_, fb] = oklchToLinearSrgb(fg)
  const [br, bg_, bb] = oklchToLinearSrgb(bg)
  return wcagLuminance(
    fr * alpha + br * (1 - alpha),
    fg_ * alpha + bg_ * (1 - alpha),
    fb * alpha + bb * (1 - alpha),
  )
}

const OKLCH_VALUE = /^oklch\(\s*([0-9.]+)(%?)\s+([0-9.]+)\s+([0-9.]+)\s*(?:\/\s*([0-9.]+)(%?)\s*)?\)$/i

export function parseOklchColor(value: string): (Oklch & { alpha: number }) | null {
  const match = OKLCH_VALUE.exec(value.trim())
  if (!match) return null
  const lightness = Number(match[1])
  const alphaValue = match[5] === undefined ? 1 : Number(match[5]) / (match[6] ? 100 : 1)
  return { l: match[2] ? lightness / 100 : lightness, c: Number(match[3]), h: Number(match[4]), alpha: alphaValue }
}

const HEX_VALUE = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

function decodeSrgbChannel(encoded: number): number {
  const unit = encoded / 255
  return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4
}

function linearSrgbToOklch(r: number, g: number, b: number): Oklch {
  const lms_l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const lms_m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const lms_s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const l = 0.2104542553 * lms_l + 0.793617785 * lms_m - 0.0040720468 * lms_s
  const a = 1.9779984951 * lms_l - 2.428592205 * lms_m + 0.4505937099 * lms_s
  const bAxis = 0.0259040371 * lms_l + 0.7827717662 * lms_m - 0.808675766 * lms_s
  const hue = (Math.atan2(bAxis, a) * 180) / Math.PI
  return { l, c: Math.hypot(a, bAxis), h: hue < 0 ? hue + 360 : hue }
}

export function parseHexColor(value: string): (Oklch & { alpha: number }) | null {
  const match = HEX_VALUE.exec(value.trim())
  if (!match) return null
  const digits = match[1]
  const pairs = digits.length <= 4 ? [...digits].map((digit) => digit + digit) : digits.match(/../g) ?? []
  const [r, g, b, a] = pairs.map((pair) => Number.parseInt(pair, 16))
  return {
    ...linearSrgbToOklch(decodeSrgbChannel(r), decodeSrgbChannel(g), decodeSrgbChannel(b)),
    alpha: a === undefined ? 1 : a / 255,
  }
}

export function parseCssColor(value: string): (Oklch & { alpha: number }) | null {
  return parseOklchColor(value) ?? parseHexColor(value)
}

function encodeSrgbChannel(linear: number): number {
  const clamped = Math.max(0, Math.min(1, linear))
  const encoded = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055
  return Math.round(encoded * 255)
}

export function oklchToRgbString(oklch: Oklch, alpha = 1): string {
  const [r, g, b] = oklchToLinearSrgb(oklch).map(encodeSrgbChannel)
  return alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export function contrastRatio(l1: number, l2: number): number {
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}
