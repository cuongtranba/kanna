import { UI_GUIDE_TOOL_NAME, VALIDATE_UI_TOOL_NAME } from "#shared/tools.ts"
import { alternatives, GENUI_ACTIONS, GENUI_COMPONENTS } from "#shared/genui/catalog.ts"
import {
  DERIVED_OPS,
  DIMENSION_KINDS,
  INLINE_DATASET_MAX_BYTES,
  INLINE_DATASET_MAX_ROWS,
  METRIC_AGGREGATES,
  METRIC_DIRECTIONS,
  METRIC_FORMATS,
  TIME_GRAINS,
} from "#shared/genui/datasets.ts"
import { COMPARE_MODES } from "#shared/genui/period.ts"
import { DATASET_FILTER_OPS } from "#shared/genui/query.ts"
import { KANNA_UI_FENCE_LANGUAGE } from "#shared/genui/fences.ts"

const EXAMPLE = JSON.stringify({
  version: 1,
  title: "Revenue",
  root: "page",
  state: { period: "last-12-months", compare: "budget" },
  datasets: {
    pnl: {
      source: "inline",
      columns: ["month", "customer", "scenario", "revenue"],
      rows: [
        ["2026-07", "Acme", "Actual", 42000],
        ["2026-07", "Acme", "Budget", 40000],
        ["2026-08", "Acme", "Actual", 47500],
        ["2026-08", "Acme", "Budget", 41000],
      ],
      metrics: { revenue: { format: "currency", currency: "USD" } },
      dimensions: { month: { kind: "time", grain: "month" }, customer: {} },
      scenario: { column: "scenario", actual: "Actual", budget: "Budget" },
    },
  },
  elements: {
    page: { type: "Stack", children: ["controls", "headline", "trend"] },
    controls: { type: "Grid", props: { columns: 2 }, children: ["period", "compare"] },
    period: { type: "PeriodSelector", props: { value: { $bindState: "/period" } } },
    compare: { type: "CompareSelector", props: { value: { $bindState: "/compare" } } },
    headline: { type: "FinancialMetric", props: { dataset: "pnl", metric: "revenue", period: { $state: "/period" }, compareWith: { $state: "/compare" } } },
    trend: {
      type: "FinancialChart",
      props: { chart: "line", dataset: "pnl", metric: "revenue", dimension: "month", period: { $state: "/period" }, compareWith: { $state: "/compare" }, drilldown: { dimension: "customer" }, explain: true },
    },
  },
})

export interface GenUIPromptOptions {
  canValidate: boolean
}

export function renderGenUIPointerSection(): string {
  return [
    "## Generative UI",
    "",
    `Kanna renders a \`\`\`${KANNA_UI_FENCE_LANGUAGE} fence in your reply as an interactive view: charts, dashboards, sortable tables, test results, changed files and explorable flow diagrams. Use it for reports and interactive summaries of structured results. Use a markdown table for a small static table, and mermaid for a diagram the reader only needs to look at.`,
    "",
    `Before the first view you write in a chat, call \`${UI_GUIDE_TOOL_NAME}\`: it returns the spec format with every component and action. Check each view with \`${VALIDATE_UI_TOOL_NAME}\` before you send it.`,
  ].join("\n")
}

export function renderGenUIPromptSection(options: GenUIPromptOptions): string {
  const components = Object.entries(GENUI_COMPONENTS).map(([name, def]) => `- ${name}(${def.signature})${def.children ? " [children]" : ""} — ${def.description}`)
  const actions = Object.entries(GENUI_ACTIONS).map(([name, def]) => `- ${name} ${def.signature} [${def.class}] — ${def.description}`)
  const validation = options.canValidate
    ? `Before you send a view, call \`${VALIDATE_UI_TOOL_NAME}\` with the JSON and fix whatever it rejects; it also checks that file datasets resolve.`
    : "Kanna validates the view when your turn ends and asks you once to fix it if it is invalid, so check it against the rules below."
  return [
    "## Generative UI",
    "",
    `Kanna renders a \`\`\`${KANNA_UI_FENCE_LANGUAGE} fence in your reply as an interactive view built from Kanna's own components. Use it for reports, dashboards, charts, and interactive summaries of structured results (test runs, diagnostics, changed files). Do not use it for prose, a small static table (write a markdown table), or a diagram the reader only needs to look at (write mermaid); use FlowDiagram when they should explore one — click a step to open its file or ask about it, read per-step status, or watch a live run. You decide WHAT to show; Kanna renders it, fetches the data, and runs the actions.`,
    "",
    validation,
    "",
    "The fence holds ONE JSON object: {\"version\":1, \"title\"?, \"root\": key, \"elements\": {key: {\"type\", \"props\", \"children\"?: [keys], \"on\"?: {event: {\"action\", \"params\"}}, \"visible\"?}}, \"state\"?, \"datasets\"?}.",
    "",
    "Rules:",
    "- Only the components and actions listed here. Never JavaScript, JSX, HTML, colours, pixel sizes, or chart-library options.",
    "- Data lives in datasets and is referenced by id; never put rows into component props. Sources:",
    `  - inline — the default for any data you already hold: a tool or query result, numbers you computed, rows the user gave you. Write it as a table, {"source":"inline","columns":["month","revenue"],"rows":[["2026-07",42000],…]} (rows as objects also work). A tool result already shaped {columns, rows} can be pasted as is. At most ${INLINE_DATASET_MAX_ROWS} rows and ${INLINE_DATASET_MAX_BYTES / 1024} KB, so aggregate before you embed.`,
    "  - file — {\"source\":\"file\",\"path\":\"relative/to/cwd.csv\",\"format\"?:\"csv\"|\"json\",\"rowsPath\"?} — only for a data file that already exists in the workspace. Never write a file just to feed a view.",
    "  - mcp — {\"source\":\"mcp\",\"server\":\"<configured MCP server>\",\"tool\":\"<read-only tool>\",\"arguments\"?:{…},\"rowsPath\"?} — when the view should re-query the tool live instead of showing a snapshot.",
    `- Every dataset declares its semantics: "metrics": {id: {"column"?, "label"?, "format": ${alternatives(METRIC_FORMATS)}, "currency"?, "aggregate"?: ${alternatives(METRIC_AGGREGATES)}, "derived"?: {"op": ${alternatives(DERIVED_OPS)}, "of": [metric ids]}, "direction"?: ${alternatives(METRIC_DIRECTIONS)}}} and "dimensions": {id: {"column"?, "label"?, "kind"?: ${alternatives(DIMENSION_KINDS)}, "grain"?: ${alternatives(TIME_GRAINS)}, "order"?, "parent"?}}; optionally "scenario": {"column", "actual", "budget"?, "forecast"?}, "fiscalYearStartMonth", "refreshSeconds". Percent values are ratios (0.142 means 14.2%). Balances (cash, receivables) aggregate with "last".`,
    "- Periods: all, last-N-days|months|quarters|years, ytd, qtd, mtd, fy2026, 2026, 2026-Q3, 2026-08, 2026-08-15, or {\"from\",\"to\"}. Relative periods count back from the latest date in the data.",
    `- compareWith: ${COMPARE_MODES.join(", ")} (the last two need the scenario column), or none.`,
    "- Selectors bind with {\"$bindState\":\"/path\"}; other props read the value with {\"$state\":\"/path\"}. Seed defaults in \"state\". {\"$template\":\"text ${/path}\"} and {\"$cond\":…,\"$then\":…,\"$else\":…} are also allowed.",
    `- "filters" is always an array, [{"dimension", "op"?: ${alternatives(DATASET_FILTER_OPS)}, "value"}], never an object. To filter by a selector's choice, write [{"dimension":"currency","value":{"$state":"/currency"}}]. "totals" on a table or statement is an array, [{"label","groups":[…]}], never true.`,
    "- FlowDiagram nodes and edges are the diagram itself, so they go in props, not a dataset. Never give positions or sizes; Kanna lays the diagram out and picks the direction unless you set one.",
    "- FlowDiagram edge type states intent. \"static\" (the default) is a relationship that simply exists — architecture, a dependency, a decision branch, a run that already finished or has not started. \"flow\" is a path work is moving along RIGHT NOW — a live run, a request in flight, a job streaming — and Kanna animates it; use it only for those edges. style \"dashed\" means optional or conditional, never in progress.",
    "- Exploration — changing the period or comparison, drilling into a chart, sorting — runs inside Kanna without you. Only [agent] actions come back to you, as a message carrying a ```kanna-ui-intent block of structured context.",
    "",
    "Components:",
    ...components,
    "",
    "Actions (class in brackets; agent actions reach you only when the user clicks):",
    ...actions,
    "",
    "Example:",
    `\`\`\`${KANNA_UI_FENCE_LANGUAGE}`,
    EXAMPLE,
    "```",
  ].join("\n")
}
