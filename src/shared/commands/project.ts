import { z } from "zod"
import { defineCommand, defineCommands, noParams, noResult, REMOTE_ALLOWED, remoteExcluded } from "#shared/commands/define.ts"
import { projectIdParams, projectIdShape } from "#shared/commands/fragments.ts"
import { diffPatchResultSchema } from "#shared/git-diff-types.schema.ts"
import { harnessProfileSchema } from "#shared/harness-profile.schema.ts"
import {
  importClaudeSessionsResultSchema,
  importSessionsByIdsResultSchema,
  projectDeleteResultSchema,
  projectIdResultSchema,
  projectListPathsResultSchema,
  projectRouteSchema,
  uploadDeleteResultSchema,
} from "#shared/commands/results/project.ts"

export const projectCommands = defineCommands(
  defineCommand("project.open", {
    result: projectIdResultSchema,
    params: z.object({ localPath: z.string().describe("Absolute path of the folder on the machine running Kanna") }),
    summary: "Open an existing folder as a project, registering it if new.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("project.create", {
    result: projectIdResultSchema,
    params: z.object({
      localPath: z.string().describe("Absolute path of the folder to create"),
      title: z.string().describe("Display title of the project"),
    }),
    summary: "Create a project directory and register it as a project.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("project.remove", {
    result: noResult,
    params: projectIdParams,
    summary: "Hide a project from the sidebar; reopening the folder restores it.",
    risk: "destructive",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("project.delete", {
    result: projectDeleteResultSchema,
    params: projectIdParams,
    summary: "Permanently delete a project with its chats, boards, shares, worktrees and stored files.",
    risk: "destructive",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("project.setStar", {
    result: noResult,
    params: z.object({ ...projectIdShape, starred: z.boolean() }),
    summary: "Star or unstar a project.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("project.setInstructions", {
    result: noResult,
    params: z.object({ ...projectIdShape, instructions: z.string() }),
    summary: "Set the standing instructions added to every chat in the project.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("project.setHarness", {
    result: noResult,
    params: z.object({ ...projectIdShape, harness: harnessProfileSchema }),
    summary: "Set the project's harness profile: the boundary agents run inside, network access, prompt sections, identity and defaults.",
    risk: "destructive",
    remote: remoteExcluded("It can lift the boundary that confines agents, so only the local UI may change it"),
  }),
  defineCommand("project.readDiffPatch", {
    params: z.object({ ...projectIdShape, path: z.string(), chatId: z.string().optional() }),
    result: diffPatchResultSchema,
    summary: "Read the git patch of one changed file in the project.",
    risk: "read",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("project.listPaths", {
    params: z.object({ ...projectIdShape, query: z.string().optional(), limit: z.number().optional() }),
    result: projectListPathsResultSchema,
    summary: "List files and folders of a project for path autocomplete, best matches first; an empty query lists the top level.",
    risk: "read",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("project.route", {
    params: z.object({ message: z.string().trim().min(1).describe("First message of a session that has no project yet") }),
    result: projectRouteSchema,
    summary: "Find the project a message belongs to: the likeliest few, best first, and whether Kanna is sure of the first.",
    risk: "read",
    remote: remoteExcluded("Remote clients choose the project themselves from list_projects"),
  }),
  defineCommand("upload.delete", {
    params: z.object({ ...projectIdShape, storedName: z.string() }),
    result: uploadDeleteResultSchema,
    summary: "Delete one stored upload of a project, such as an attachment that was never sent.",
    risk: "destructive",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("sessions.importClaude", {
    result: importClaudeSessionsResultSchema,
    params: noParams,
    summary: "Import all Claude Code sessions found on this machine as chats.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("sessions.importClaudeSession", {
    result: importSessionsByIdsResultSchema,
    params: z.object({ sessionIds: z.array(z.string()) }),
    summary: "Import specific Claude Code sessions by id.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("sidebar.reorderProjectGroups", {
    result: noResult,
    params: z.object({ projectIds: z.array(z.string()) }),
    summary: "Set the sidebar order of project groups.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
)
