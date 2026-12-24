import { createRecorder, type Recorder } from "#e2e/research/gpu-rendering/lab/recorder.ts"

interface Surface {
  mount(root: HTMLElement, params: URLSearchParams, recorder: Recorder): Promise<object>
}

const SURFACES = import.meta.glob<Surface>("/*/mount*Lab.{ts,tsx}")

const params = new URLSearchParams(location.search)
const surface = params.get("surface") ?? "chat"
const root = document.getElementById("root")
const load = Object.entries(SURFACES).find(([path]) => path.startsWith(`/${surface}/`))?.[1]
if (!root || !load) throw new Error(`no surface ${surface}`)

const recorder = createRecorder()
const { mount } = await load()
Object.assign(window, { kannaLab: await mount(root, params, recorder) })
document.documentElement.dataset.labReady = surface
