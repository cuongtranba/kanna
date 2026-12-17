export interface LandscapePalette {
  readonly sky: readonly [string, string, string, string]
  readonly sun: string
  readonly haze: string
  readonly ridges: readonly [string, string, string, string, string]
  readonly birds: string
  readonly wash: readonly [string, string, string]
  readonly fade: readonly [string, string]
}

export const LANDSCAPE_WIDTH = 2000
export const LANDSCAPE_HEIGHT = 580
export const HOME_LANDSCAPE_SEED = 182
export const SCENERY_SCALE = 0.4

export function projectScenerySeed(toneIndex: number): number {
  return 184 + toneIndex * 371
}

const RIDGES: ReadonlyArray<{ readonly points: readonly number[]; readonly amp: number; readonly trees: number }> = [
  { points: [322, 231, 330, 201, 275, 222, 300, 210, 260], amp: 76, trees: 0 },
  { points: [280, 345, 224, 301, 253, 337, 330, 281, 183], amp: 56, trees: 0 },
  { points: [195, 261, 375, 310, 345, 282, 360, 310, 245], amp: 43, trees: 18 },
  { points: [263, 351, 399, 418, 338, 381, 429, 354, 285], amp: 40, trees: 45 },
  { points: [352, 441, 490, 485, 427, 490, 451, 411, 322], amp: 31, trees: 105 },
]

const BIRDS: ReadonlyArray<readonly [number, number, number]> = [[1210, 161, 15], [1256, 137, 11], [1290, 171, 9], [1170, 185, 8], [1330, 133, 7]]

export function drawLandscape(canvas: HTMLCanvasElement, start: number, scale: number, palette: LandscapePalette): void {
  const w = LANDSCAPE_WIDTH
  const h = LANDSCAPE_HEIGHT
  canvas.width = w * scale
  canvas.height = h * scale
  const g = canvas.getContext("2d")
  if (!g) return
  let seed = start
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  g.scale(scale, scale)
  const sky = g.createLinearGradient(0, 0, 0, h)
  palette.sky.forEach((color, index) => sky.addColorStop(index / 3, color))
  g.fillStyle = sky
  g.fillRect(0, 0, w, h)
  g.fillStyle = palette.sun
  g.beginPath()
  g.arc(1480, 230, 93, 0, 7)
  g.fill()
  for (let index = 0; index < 45; index++) {
    g.fillStyle = palette.haze
    g.fillRect(random() * w, 190 + random() * 150, 50 + random() * 400, random() * 4)
  }
  RIDGES.forEach((ridge, ridgeIndex) => {
    let line = [...ridge.points]
    let amp = ridge.amp
    for (let pass = 0; pass < 8; pass++) {
      const next: number[] = []
      for (let index = 1; index < line.length; index++) {
        const before = line[index - 1] ?? 0
        const after = line[index] ?? 0
        next.push(before, (before + after) / 2 + (random() - 0.5) * amp)
      }
      line = [...next, line[line.length - 1] ?? 0]
      amp *= 0.58
    }
    g.fillStyle = palette.ridges[ridgeIndex] ?? palette.ridges[0]
    g.beginPath()
    g.moveTo(0, h)
    line.forEach((value, index) => g.lineTo((index * w) / (line.length - 1), value))
    g.lineTo(w, h)
    g.fill()
    if (!ridge.trees) return
    line.forEach((value, index) => {
      if (random() > 0.32) return
      const x = (index * w) / (line.length - 1)
      const size = random() ** 4 * ridge.trees + 5
      for (let step = 0; step < 10; step++) {
        const top = value - size + (step * size) / 11
        const half = (size * (step + 2)) / 75
        g.beginPath()
        g.moveTo(x, top)
        g.lineTo(x - half, top + size * 0.28)
        g.lineTo(x + half, top + size * 0.28)
        g.fill()
      }
    })
  })
  g.strokeStyle = palette.birds
  g.lineWidth = 2.6
  for (const [x, y, size] of BIRDS) {
    g.beginPath()
    g.moveTo(x - size, y - 6)
    g.quadraticCurveTo(x - 4, y - 6, x, y + 3)
    g.quadraticCurveTo(x + 5, y - 9, x + size, y - 9)
    g.stroke()
  }
  const pixels = g.getImageData(0, 0, canvas.width, canvas.height)
  const data = pixels.data
  for (let index = 0; index < data.length; index += 4) {
    const noise = random() * 19 - 9
    for (let channel = 0; channel < 3; channel++) data[index + channel] = (data[index + channel] ?? 0) + noise
  }
  g.putImageData(pixels, 0, 0)
  const wash = g.createLinearGradient(0, 0, w, 0)
  wash.addColorStop(0, palette.wash[0])
  wash.addColorStop(0.39, palette.wash[1])
  wash.addColorStop(0.67, palette.wash[2])
  g.fillStyle = wash
  g.fillRect(0, 0, w, h)
  const fade = g.createLinearGradient(0, 335, 0, h)
  fade.addColorStop(0, palette.fade[0])
  fade.addColorStop(1, palette.fade[1])
  g.fillStyle = fade
  g.fillRect(0, 0, w, h)
}

export function readLandscapePalette(read: (name: string) => string): LandscapePalette {
  const token = (name: string) => read(`--landscape-${name}`).trim()
  return {
    sky: [token("sky-1"), token("sky-2"), token("sky-3"), token("sky-4")],
    sun: token("sun"),
    haze: token("haze"),
    ridges: [token("ridge-1"), token("ridge-2"), token("ridge-3"), token("ridge-4"), token("ridge-5")],
    birds: token("birds"),
    wash: [token("wash-1"), token("wash-2"), token("wash-3")],
    fade: [token("fade-1"), token("fade-2")],
  }
}
