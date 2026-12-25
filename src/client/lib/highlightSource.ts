export interface HighlightInput {
  source: string
  lang: string
  theme: "github-dark" | "github-light"
}

export type HighlightRequest = HighlightInput & { id: number }
export type HighlightReply = { id: number; html: string } | { id: number; error: string }

export async function highlightSource({ source, lang, theme }: HighlightInput): Promise<string> {
  const { codeToHtml } = await import("shiki")
  return codeToHtml(source, { lang, theme })
}
