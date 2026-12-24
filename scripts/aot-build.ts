import { mkdirSync, readFileSync, renameSync, rmSync } from "node:fs"
import { basename, dirname, join } from "node:path"

export interface AotProgram {
  readonly entry: string
  readonly outfile: string
  readonly compile: Omit<Bun.CompileBuildOptions, "aot" | "outfile">
}

export function embedsJavaScriptBundle(executable: Buffer, entry: string): boolean {
  return executable.includes(`// ${entry}`)
}

export async function compileAheadOfTime({ entry, outfile, compile }: AotProgram): Promise<void> {
  const stagingDir = join(dirname(outfile), ".building")
  const staged = join(stagingDir, basename(outfile))
  rmSync(stagingDir, { recursive: true, force: true })
  mkdirSync(stagingDir, { recursive: true })
  try {
    await Bun.build({ entrypoints: [entry], compile: { ...compile, aot: true, outfile: staged } })
    if (embedsJavaScriptBundle(readFileSync(staged), entry)) {
      throw new Error(`Bun ${Bun.version} did not compile ${outfile} ahead of time; Bun before 1.5 ignores the aot option`)
    }
    renameSync(staged, outfile)
  } finally {
    rmSync(stagingDir, { recursive: true, force: true })
  }
}
