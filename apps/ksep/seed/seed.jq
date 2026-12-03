.claudeAuth = {tokens: [$tok], concurrencyDefault: (.claudeAuth.concurrencyDefault // 1)}
| .customModels = ($m[0] // .customModels)
| .providerDefaults.claude.model = "claude-opus-5-5"
| .providerDefaults.claude.modelOptions.reasoningEffort = "high"
