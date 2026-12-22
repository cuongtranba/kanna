---
target: c3-226
scope: block
base: c3-226#n14662@v1:sha256:fe6bf4708817185e3805a9785fa64991dac46fc0cad040f17d8f6f5e3e0cd1a3
---
| Mermaid validation silently disabled or stripped of its detail | A mermaid upgrade needs a DOM again, or rewords the "Error at line N, column M:" frame that parseMermaidError reads, so a rejection loses its line, excerpt and hint | The test setup registers happy-dom globally and would mask a DOM dependency, so the adapter suite also drives a SUBPROCESS with no document; the same suite runs the real parser through validateMermaid and asserts the line, excerpt and quoted fix | bun run test src/server/mermaid-parse.adapter.test.ts |
