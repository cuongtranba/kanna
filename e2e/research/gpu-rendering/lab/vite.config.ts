import { resolve } from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite-plus"
import { swapModules } from "#e2e/research/gpu-rendering/lab/swapModules.ts"

const lab = import.meta.dirname
const repo = resolve(lab, "..", "..", "..", "..")

export default defineConfig({
  root: lab,
  base: "./",
  publicDir: resolve(repo, "public"),
  plugins: [swapModules(), react()],
  worker: { format: "es" },
  build: { target: "esnext", outDir: resolve(repo, "e2e", ".output", "gpu-lab"), emptyOutDir: true, reportCompressedSize: false },
})
