---
target: c3-114
scope: block
base: c3-114#n13285@v1:sha256:25a7685a0d2309169bf5ffc3a15d70f494f5af59cbbfc2f792f3591130746340
---
| Initialization | Components are imported statically and picked by a switch on kind; only mermaid and shiki load on first use. With `rendering.highlightInWorker` on (off by default) shiki runs in one shared worker, src/client/lib/codeHighlighter.ts, and on the main thread once that worker fails | c3-113 |
