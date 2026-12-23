import { tool } from "@anthropic-ai/claude-agent-sdk"
import { z } from "zod"
import { formatGenUIIssues, type DatasetDecl } from "#shared/genui/index.ts"
import { fail, ok, type ToolResult } from "#server/kanna-mcp-tool.ts"
import { datasetFileReader } from "#server/genui/dataset-file.adapter.ts"
import { checkFileDatasetInCwd } from "#server/genui/dataset-service.ts"
import { reviewGenUISpec } from "#server/genui/genui-guard.ts"

export const VALIDATE_UI_DESCRIPTION =
  "Check a Kanna generative-UI spec BEFORE you put it in a ```kanna-ui fence. "
  + "Pass the JSON object without the fence. A rejection lists every problem by path: "
  + "unknown components or actions, props of the wrong type, dataset metrics that do not exist, "
  + "and file datasets that are missing or outside the working directory. Cheap — call it for every view."

export const validateUiInputShape = {
  spec: z.string().describe("The complete spec JSON, without the surrounding ``` fence."),
}

export async function runValidateUi(
  source: string,
  checkDataset: (decl: DatasetDecl) => Promise<string | null>,
): Promise<ToolResult> {
  const review = await reviewGenUISpec(source, checkDataset)
  if (review.issues.length === 0) return ok("VALID")
  return fail(`INVALID — fix these and validate again:\n${formatGenUIIssues(review.issues)}`)
}

export function buildValidateUiToolList(chatId: string | null, cwd: string) {
  if (!chatId) return []
  return [
    tool("validate_ui", VALIDATE_UI_DESCRIPTION, validateUiInputShape, async (input) =>
      await runValidateUi(input.spec, (decl) => checkFileDatasetInCwd(datasetFileReader, cwd, decl))),
  ]
}
