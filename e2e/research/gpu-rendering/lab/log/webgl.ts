import type { Painter, Viewport } from "#e2e/research/gpu-rendering/lab/log/painter.ts"
import { createScene, INSTANCE_BYTES, type AtlasPatch, type Scene } from "#e2e/research/gpu-rendering/lab/log/scene.ts"
import { BYTES_PER_PIXEL, createStageCanvas } from "#e2e/research/gpu-rendering/lab/log/stageCanvas.ts"

const VERTEX = `#version 300 es
layout(location = 0) in vec4 quad;
layout(location = 1) in vec4 tile;
uniform vec3 view;
out vec2 texel;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 position = quad.xy + corner * quad.zw - vec2(0.0, view.z);
  texel = tile.xy + corner * tile.zw;
  gl_Position = vec4(position / view.xy * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D atlas;
in vec2 texel;
out vec4 color;
void main() {
  vec4 ink = texelFetch(atlas, ivec2(texel), 0);
  color = vec4(ink.rgb * ink.a, ink.a);
}`

function link(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)
    if (!shader) throw new Error("the WebGL context is lost")
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "the WebGL program did not link")
  return program
}

export function createWebglPainter(stage: HTMLElement): Painter {
  const canvas = createStageCanvas(stage)
  const gl = canvas.element.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true })
  const loseContext = gl?.getExtension("WEBGL_lose_context")
  const release = () => {
    if (gl && !gl.isContextLost()) loseContext?.loseContext()
    canvas.remove()
  }

  const setUp = () => {
    if (!gl) throw new Error("this browser has no hardware WebGL2")
    const program = link(gl)
    const view = gl.getUniformLocation(program, "view")
    const buffer = gl.createBuffer()
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    for (const location of [0, 1]) {
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, 4, gl.SHORT, false, INSTANCE_BYTES, (location * INSTANCE_BYTES) / 2)
      gl.vertexAttribDivisor(location, 1)
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    return { gl, view, buffer, program }
  }

  const upload = (context: WebGL2RenderingContext, { size, top, height, pixels }: AtlasPatch) => {
    if (textureSize !== size) {
      context.deleteTexture(texture)
      texture = context.createTexture()
      textureSize = size
      context.bindTexture(context.TEXTURE_2D, texture)
      context.texStorage2D(context.TEXTURE_2D, 1, context.RGBA8, size, size)
      context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MIN_FILTER, context.NEAREST)
      context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MAG_FILTER, context.NEAREST)
    }
    context.texSubImage2D(context.TEXTURE_2D, 0, 0, top, size, height, context.RGBA, context.UNSIGNED_BYTE, pixels)
  }

  let texture: WebGLTexture | null = null
  let textureSize = 0
  let viewport: Viewport | null = null
  let scene: Scene | null = null

  const start = () => {
    try {
      return setUp()
    } catch (error) {
      release()
      throw error
    }
  }
  const ready = start()

  return {
    paint(frame) {
      if (viewport !== frame.viewport || !scene) {
        viewport = frame.viewport
        canvas.element.width = viewport.width
        canvas.element.height = viewport.height
        canvas.fit(viewport)
        ready.gl.viewport(0, 0, viewport.width, viewport.height)
        scene = createScene(viewport)
        ready.gl.clearColor(...scene.background, 1)
      }
      const { instances, atlas, count } = scene.update(frame.rows)
      if (atlas) upload(ready.gl, atlas)
      if (instances) ready.gl.bufferData(ready.gl.ARRAY_BUFFER, instances, ready.gl.DYNAMIC_DRAW)
      ready.gl.uniform3f(ready.view, viewport.width, viewport.height, frame.offset)
      ready.gl.clear(ready.gl.COLOR_BUFFER_BIT)
      ready.gl.drawArraysInstanced(ready.gl.TRIANGLE_STRIP, 0, 4, count)
    },
    drained: () => Promise.resolve(),
    lost: new Promise((resolve) => canvas.element.addEventListener("webglcontextlost", () => resolve("the WebGL context was lost"), { once: true })),
    lose: () => loseContext?.loseContext(),
    bytes: () => canvas.element.width * canvas.element.height * BYTES_PER_PIXEL + (scene?.bytes() ?? 0),
    dispose() {
      ready.gl.deleteTexture(texture)
      ready.gl.deleteBuffer(ready.buffer)
      ready.gl.deleteProgram(ready.program)
      release()
    },
  }
}
