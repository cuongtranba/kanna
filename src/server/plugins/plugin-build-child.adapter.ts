import { errorMessage, toError } from "#shared/errors.ts"
import {
  buildPluginBundlesInProcess,
  PLUGIN_BUILD_RESULT_MARKER,
  type BuildPluginBundlesResult,
} from "#server/plugins/plugin-build.adapter.ts"

function writeVerdict(result: BuildPluginBundlesResult): Promise<void> {
  return new Promise((resolveWrite) => {
    process.stdout.write(`${PLUGIN_BUILD_RESULT_MARKER}${JSON.stringify(result)}\n`, () => resolveWrite())
  })
}

async function build([sourceDir, entry]: readonly string[]): Promise<void> {
  const result =
    sourceDir !== undefined && entry !== undefined
      ? await buildPluginBundlesInProcess({ sourceDir, entry })
      : { ok: false as const, errors: ["plugin build child needs sourceDir and entry arguments"] }
  await writeVerdict(result)
  process.exit(0)
}

export function runPluginBuildChild(args: readonly string[]): Promise<void> {
  return build(args).catch(async (error) => {
    await writeVerdict({ ok: false, errors: [errorMessage(toError(error))] })
    process.exit(0)
  })
}
