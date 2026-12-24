import process from "node:process"
import { PLUGIN_BUILD_ROLE, PLUGIN_HOST_ROLE } from "#server/executable.adapter.ts"
import { CLI_CHILD_MODE, CLI_CHILD_MODE_ENV_VAR } from "#server/restart.ts"

const [role, ...roleArgs] = process.argv.slice(2)

if (role === PLUGIN_BUILD_ROLE) {
  const { runPluginBuildChild } = await import("#server/plugins/plugin-build-child.adapter.ts")
  await runPluginBuildChild(roleArgs)
} else if (role === PLUGIN_HOST_ROLE) {
  const { runPluginHostChild } = await import("#server/plugins/plugin-child-entry.adapter.ts")
  await runPluginHostChild(roleArgs)
} else if (process.env[CLI_CHILD_MODE_ENV_VAR] === CLI_CHILD_MODE) {
  await import("#server/cli.ts")
} else {
  await import("#server/cli-supervisor.adapter.ts")
}
