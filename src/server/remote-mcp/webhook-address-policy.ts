const IPV4_BITS = 32
const HEXTET_COUNT = 8
const MAX_HEXTET = 0xffff
const GLOBAL_UNICAST_MASK = 0xe000
const GLOBAL_UNICAST_PREFIX = 0x2000

const NON_PUBLIC_IPV4_BLOCKS: ReadonlyArray<readonly [string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
]

function ipv4Number(address: string): number | null {
  const parts = address.split(".")
  if (parts.length !== 4) return null
  let value = 0
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const octet = Number(part)
    if (octet > 255) return null
    value = value * 256 + octet
  }
  return value
}

function inBlock(value: number, base: number, bits: number): boolean {
  const shift = IPV4_BITS - bits
  return Math.floor(value / 2 ** shift) === Math.floor(base / 2 ** shift)
}

const NON_PUBLIC_NUMBERS: ReadonlyArray<readonly [number, number]> = NON_PUBLIC_IPV4_BLOCKS.flatMap(([base, bits]) => {
  const number = ipv4Number(base)
  return number === null ? [] : [[number, bits] as const]
})

function isPublicIpv4(value: number): boolean {
  return !NON_PUBLIC_NUMBERS.some(([base, bits]) => inBlock(value, base, bits))
}

function ipv6Hextets(address: string): number[] | null {
  const withoutZone = address.split("%")[0] ?? address
  let text = withoutZone
  if (text.includes(".")) {
    const colon = text.lastIndexOf(":")
    const embedded = ipv4Number(text.slice(colon + 1))
    if (embedded === null) return null
    text = `${text.slice(0, colon + 1)}${Math.floor(embedded / 65536).toString(16)}:${(embedded % 65536).toString(16)}`
  }
  const halves = text.split("::")
  if (halves.length > 2) return null
  const head = (halves[0] ?? "") === "" ? [] : (halves[0] ?? "").split(":")
  const tail = halves.length === 2 && (halves[1] ?? "") !== "" ? (halves[1] ?? "").split(":") : []
  const missing = HEXTET_COUNT - head.length - tail.length
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null
  const groups = [...head, ...new Array<string>(missing).fill("0"), ...tail]
  if (!groups.every((group) => /^[0-9a-fA-F]{1,4}$/.test(group))) return null
  return groups.map((group) => Number.parseInt(group, 16))
}

function embeddedIpv4(high: number, low: number): number {
  return high * 65536 + low
}

function isPublicIpv6(address: string): boolean {
  const hextets = ipv6Hextets(address)
  if (hextets === null || hextets.length !== HEXTET_COUNT) return false
  const [h0 = 0, h1 = 0, h2 = 0, h3 = 0, h4 = 0, h5 = 0, h6 = 0, h7 = 0] = hextets
  const leadingZeros = h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0
  if (leadingZeros && h4 === 0 && h5 === MAX_HEXTET) return isPublicIpv4(embeddedIpv4(h6, h7))
  if (h0 === 0x64 && h1 === 0xff9b && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0) return isPublicIpv4(embeddedIpv4(h6, h7))
  if (h0 === 0x2002) return isPublicIpv4(embeddedIpv4(h1, h2))
  if ((h0 & GLOBAL_UNICAST_MASK) !== GLOBAL_UNICAST_PREFIX) return false
  if (h0 === 0x2001 && (h1 === 0 || h1 === 0xdb8)) return false
  return true
}

export function isPubliclyRoutable(address: string): boolean {
  const value = ipv4Number(address)
  if (value !== null) return isPublicIpv4(value)
  return address.includes(":") && isPublicIpv6(address)
}
