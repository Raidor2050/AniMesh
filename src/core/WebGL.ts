export function initWebGL(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  })
  if (!gl) return null
  // Required for the RGBA16F scene/bloom framebuffers. Without it every FBO is
  // incomplete and the renderer silently drops bloom, crossfades and grading.
  gl.getExtension('EXT_color_buffer_float')
  gl.clearColor(0, 0, 0, 1)
  gl.clear(gl.COLOR_BUFFER_BIT)
  return gl
}

export function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? ''
    throw new Error(`Shader compile error:\n${log}`)
  }
  return shader
}

export function createProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string
): WebGLProgram | null {
  const vert = compileShader(gl, gl.VERTEX_SHADER, vertSrc)
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc)
  if (!vert || !frag) {
    if (vert) gl.deleteShader(vert)
    if (frag) gl.deleteShader(frag)
    return null
  }

  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader(vert)
    gl.deleteShader(frag)
    return null
  }
  gl.attachShader(program, vert)
  gl.attachShader(program, frag)
  gl.linkProgram(program)

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) ?? ''
    gl.deleteProgram(program)
    gl.deleteShader(vert)
    gl.deleteShader(frag)
    throw new Error(`Program link error:\n${log}`)
  }

  gl.deleteShader(vert)
  gl.deleteShader(frag)
  return program
}

export function createQuadVAO(gl: WebGL2RenderingContext): { vao: WebGLVertexArrayObject; buffer: WebGLBuffer } | null {
  const vao = gl.createVertexArray()
  if (!vao) return null
  gl.bindVertexArray(vao)

  const buf = gl.createBuffer()
  if (!buf) {
    gl.deleteVertexArray(vao)
    gl.bindVertexArray(null)
    return null
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -1, -1,  1, -1,  -1, 1,
    -1,  1,  1, -1,   1, 1,
  ]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

  gl.bindVertexArray(null)
  return { vao, buffer: buf }
}

export function createFBO(
  gl: WebGL2RenderingContext,
  width: number,
  height: number
): { framebuffer: WebGLFramebuffer; texture: WebGLTexture } | null {
  return createFBOScaled(gl, width, height, 1)
}

/**
 * Half/quarter-resolution variant use for the Kawase bloom chain (D12/D31): a
 * full-size scene FBO would quadruple the blur passes' fill rate for no
 * visible gain. The attached texture is resized on frame resize just like the
 * full-res scene FBOs.
 */
export function createFBOScaled(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  scale: number
): { framebuffer: WebGLFramebuffer; texture: WebGLTexture } | null {
  const framebuffer = gl.createFramebuffer()
  const texture = gl.createTexture()
  if (!framebuffer || !texture) {
    if (framebuffer) gl.deleteFramebuffer(framebuffer)
    if (texture) gl.deleteTexture(texture)
    return null
  }

  const w = Math.max(1, Math.floor(width * scale))
  const h = Math.max(1, Math.floor(height * scale))

  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.bindTexture(gl.TEXTURE_2D, null)

  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)

  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER)
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.deleteFramebuffer(framebuffer)
    gl.deleteTexture(texture)
    return null
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  return { framebuffer, texture }
}

export function resizeFBO(
  gl: WebGL2RenderingContext,
  fbo: { framebuffer: WebGLFramebuffer; texture: WebGLTexture },
  width: number,
  height: number
): boolean {
  gl.bindTexture(gl.TEXTURE_2D, fbo.texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null)
  gl.bindTexture(gl.TEXTURE_2D, null)
  // Validate the reallocated attachment so callers can degrade gracefully
  // instead of binding an incomplete FBO (which would render black).
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.framebuffer)
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  return status === gl.FRAMEBUFFER_COMPLETE
}

export function disposeFBO(gl: WebGL2RenderingContext, fbo: { framebuffer: WebGLFramebuffer; texture: WebGLTexture } | null) {
  if (!fbo) return
  gl.deleteFramebuffer(fbo.framebuffer)
  gl.deleteTexture(fbo.texture)
}

const VERT_SRC = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`

export { VERT_SRC }
