import type { output as ZodOutput } from "zod"
import { greeting } from "./greeting.shared"

export const SERVER_ONLY_MARKER = "HELLO_SERVER_ONLY_MARKER"

export function createGreeting({ name }: ZodOutput<typeof greeting.input>) {
  console.log(`greeting ${name}`)
  return { message: `Hello, ${name}` }
}
