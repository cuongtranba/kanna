import type { Painter, Viewport } from "#e2e/research/gpu-rendering/lab/log/painter.ts"
import { createScene, INSTANCE_BYTES, type Scene } from "#e2e/research/gpu-rendering/lab/log/scene.ts"
import { BYTES_PER_PIXEL, createStageCanvas } from "#e2e/research/gpu-rendering/lab/log/stageCanvas.ts"

const SHADER = `
struct Corner { @builtin(position) position: vec4f, @location(0) texel: vec2f }
@group(0) @binding(0) var<uniform> view: vec4f;
@group(0) @binding(1) var atlas: texture_2d<f32>;

@vertex fn placeCorner(@builtin(vertex_index) index: u32, @location(0) quad: vec4i, @location(1) tile: vec4i) -> Corner {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  let position = vec2f(quad.xy) + corner * vec2f(quad.zw) - vec2f(0.0, view.z);
  return Corner(vec4f(position / view.xy * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0), vec2f(tile.xy) + corner * vec2f(tile.zw));
}

@fragment fn inkTexel(@location(0) texel: vec2f) -> @location(0) vec4f {
  let ink = textureLoad(atlas, vec2i(texel), 0);
  return vec4f(ink.rgb * ink.a, ink.a);
}`
const VIEW_BYTES = 16

declare const GPUBufferUsage: Record<"VERTEX" | "UNIFORM" | "COPY_DST", number>
declare const GPUTextureUsage: Record<"TEXTURE_BINDING" | "COPY_DST", number>

async function openDevice(): Promise<GPUDevice> {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter || adapter.info.isFallbackAdapter) throw new Error("this browser has no hardware WebGPU adapter")
  return adapter.requestDevice()
}

export async function createWebgpuPainter(stage: HTMLElement): Promise<Painter> {
  const device = await openDevice()
  const canvas = createStageCanvas(stage)
  const found = canvas.element.getContext("webgpu")
  const context = found instanceof GPUCanvasContext ? found : null
  const release = () => {
    context?.unconfigure()
    device.destroy()
    canvas.remove()
  }

  const setUp = async () => {
    if (!context) throw new Error("this canvas has no WebGPU context")
    const format = navigator.gpu.getPreferredCanvasFormat()
    context.configure({ device, format, alphaMode: "opaque" })
    const module = device.createShaderModule({ code: SHADER })
    const pipeline = await device.createRenderPipelineAsync({
      layout: "auto",
      vertex: {
        module,
        buffers: [{
          arrayStride: INSTANCE_BYTES,
          stepMode: "instance",
          attributes: [{ shaderLocation: 0, offset: 0, format: "sint16x4" }, { shaderLocation: 1, offset: INSTANCE_BYTES / 2, format: "sint16x4" }],
        }],
      },
      fragment: {
        module,
        targets: [{ format, blend: { color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" }, alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" } } }],
      },
      primitive: { topology: "triangle-strip" },
    })
    return { context, pipeline, view: device.createBuffer({ size: VIEW_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }) }
  }

  const ready = await setUp().catch((error: Error) => {
    release()
    throw error
  })

  let buffer: GPUBuffer | null = null
  let texture: GPUTexture | null = null
  let bindings: GPUBindGroup | null = null
  let viewport: Viewport | null = null
  let scene: Scene | null = null

  return {
    paint(frame) {
      if (viewport !== frame.viewport || !scene) {
        viewport = frame.viewport
        canvas.element.width = viewport.width
        canvas.element.height = viewport.height
        canvas.fit(viewport)
        scene = createScene(viewport)
      }
      const { instances, atlas, count } = scene.update(frame.rows)
      if (atlas) {
        if (texture?.width !== atlas.size) {
          texture?.destroy()
          texture = device.createTexture({ size: [atlas.size, atlas.size], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST })
          bindings = device.createBindGroup({ layout: ready.pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ready.view } }, { binding: 1, resource: texture.createView() }] })
        }
        device.queue.writeTexture({ texture, origin: [0, atlas.top] }, atlas.pixels, { bytesPerRow: atlas.size * BYTES_PER_PIXEL }, [atlas.size, atlas.height])
      }
      if (instances) {
        if (!buffer || buffer.size < instances.byteLength) {
          buffer?.destroy()
          buffer = device.createBuffer({ size: Math.max(INSTANCE_BYTES, instances.byteLength * 2), usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST })
        }
        device.queue.writeBuffer(buffer, 0, instances)
      }
      device.queue.writeBuffer(ready.view, 0, new Float32Array([viewport.width, viewport.height, frame.offset, 0]))
      const [r, g, b] = scene.background
      const encoder = device.createCommandEncoder()
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: ready.context.getCurrentTexture().createView(), clearValue: { r, g, b, a: 1 }, loadOp: "clear", storeOp: "store" }] })
      if (count > 0) {
        pass.setPipeline(ready.pipeline)
        pass.setBindGroup(0, bindings)
        pass.setVertexBuffer(0, buffer)
        pass.draw(4, count)
      }
      pass.end()
      device.queue.submit([encoder.finish()])
    },
    async drained() { await Promise.race([device.queue.onSubmittedWorkDone(), device.lost]) },
    lost: Promise.race([
      device.lost.then(({ message }) => message || "the WebGPU device was lost"),
      new Promise<string>((resolve) => device.addEventListener("uncapturederror", ({ error }) => resolve(error.message), { once: true })),
    ]),
    lose: () => device.destroy(),
    bytes: () => canvas.element.width * canvas.element.height * BYTES_PER_PIXEL + (scene?.bytes() ?? 0),
    dispose: release,
  }
}
