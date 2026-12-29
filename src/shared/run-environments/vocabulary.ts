import { RUN_HARNESSES } from "#shared/run-environments/provider-traits.ts"

export const ENVIRONMENT_KINDS = ["local", "cloud"] as const
export const FOLDER_POLICIES = ["worktree", "project"] as const
export const VARIABLE_SCOPES = ["all", ...RUN_HARNESSES] as const
