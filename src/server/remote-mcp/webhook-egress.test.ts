import { describe, expect, test } from "vite-plus/test"
import { createWebhookEgress, publicEgressPolicy } from "#server/remote-mcp/webhook-egress.adapter.ts"

const NON_PUBLIC_ADDRESSES = [
  "127.0.0.1",
  "10.1.2.3",
  "172.16.0.9",
  "192.168.1.1",
  "169.254.169.254",
  "100.64.0.1",
  "0.0.0.0",
  "192.0.0.8",
  "192.0.2.5",
  "198.51.100.7",
  "203.0.113.9",
  "198.18.0.1",
  "224.0.0.1",
  "255.255.255.255",
  "::1",
  "fc00::1",
  "fd12:3456::1",
  "fe80::1",
  "::ffff:127.0.0.1",
  "::ffff:10.0.0.1",
  "2001:db8::1",
  "64:ff9b::7f00:1",
]

const PUBLIC_ADDRESSES = ["93.184.216.34", "172.15.255.254", "172.32.0.1", "2606:4700::1111"]

async function refusal(addresses: readonly string[]) {
  const egress = createWebhookEgress(publicEgressPolicy(async () => addresses))
  return egress.post({ url: new URL("https://hooks.example.test/events"), headers: {}, body: "{}" })
}

describe("webhook egress", () => {
  test.each(NON_PUBLIC_ADDRESSES)("a hostname that resolves to %s is refused before any connection", async (address) => {
    expect(await refusal([address])).toEqual({ ok: false, error: "destination_not_allowed" })
  })

  test.each(PUBLIC_ADDRESSES)("the public policy permits %s, so a public webhook is delivered", (address) => {
    expect(publicEgressPolicy().permits("hooks.example.test", address)).toBe(true)
  })

  test("one non-public address among public ones refuses the whole destination", async () => {
    expect(await refusal(["93.184.216.34", "10.0.0.1"])).toEqual({ ok: false, error: "destination_not_allowed" })
  })
})
