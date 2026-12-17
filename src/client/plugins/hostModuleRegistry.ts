import * as reactQueryModule from "@tanstack/react-query"
import * as reactModule from "react"
import * as reactJsxRuntimeModule from "react/jsx-runtime"
import * as zodModule from "zod"
import { type LoadedModule } from "#shared/dynamic-module.ts"
import { CLIENT_HOST_MODULES, hostModuleUnavailableMessage } from "#shared/plugins/host-modules.ts"
import { useKannaWorkspace } from "#client/plugins/pluginWorkspaceApi.ts"

const KANNA_PLUGIN_RUNTIME: Readonly<Record<string, LoadedModule>> = { useKannaWorkspace }

const HOST_MODULE_INSTANCES: Readonly<Record<string, LoadedModule>> = {
  "@kanna/plugin": KANNA_PLUGIN_RUNTIME,
  react: reactModule,
  "react/jsx-runtime": reactJsxRuntimeModule,
  "@tanstack/react-query": reactQueryModule,
  zod: zodModule,
}

export interface PluginHostRegistry {
  require(name: string): LoadedModule
}

export function createPluginHostRegistry(): PluginHostRegistry {
  return {
    require(name: string): LoadedModule {
      if (!CLIENT_HOST_MODULES.includes(name) || !(name in HOST_MODULE_INSTANCES)) {
        throw new Error(hostModuleUnavailableMessage(name, "client"))
      }
      return HOST_MODULE_INSTANCES[name]
    },
  }
}
