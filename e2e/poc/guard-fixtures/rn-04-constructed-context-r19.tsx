import { createContext, type ReactNode } from "react"
const Ctx = createContext({ a: 1 })
export function A({ a, children }: { a: number; children: ReactNode }) { return <Ctx value={{ a }}>{children}</Ctx> }
