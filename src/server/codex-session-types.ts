interface CodexRecordBase {
  lineIndex: number
  timestamp: number
}

export interface CodexToolCallRecord extends CodexRecordBase {
  kind: "tool_call"
  callId: string
  name: string
  input: string
  family: "custom" | "function"
}

export interface CodexToolOutputRecord extends CodexRecordBase {
  kind: "tool_output"
  callId: string
  output: string
}
