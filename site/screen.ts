import { ease } from "./handoff";

// The text stencil and the textured mesh use the same projection. A letter
// changes from ink to white exactly where the screen passes behind it.
export function screenShape(w: number, h: number, progress: number) {
  const portrait = w < h * 0.94;
  const u = ease(progress, 0.04, 0.93);
  const arc = Math.sin(u * Math.PI);
  const bend = Math.sin(ease(progress, 0.015, 0.95) * Math.PI);
  const width = w * ((portrait ? 0.61 : 0.425) + (portrait ? 0.32 : 0.495) * u);
  const height = h * ((portrait ? 0.32 : 0.36) + (portrait ? 0.525 : 0.49) * u);
  let cx =
    w * (0.5 - (portrait ? 0.115 : 0.232) * (1 - ease(progress, 0.075, 0.78)));
  let cy = h * (0.5 - 0.235 * (1 - ease(progress, 0, 0.62)) - 0.02 * arc);
  const lens = Math.max(w * 1.02, h * 1.35);
  const pitch = (0.035 - (portrait ? 0.37 : 0.61) * arc) * bend,
    yaw = (portrait ? 0.21 : 0.35) * arc;
  const roll = 0.16 * bend;
  const ca = Math.cos(pitch),
    sa = Math.sin(pitch),
    cb = Math.cos(yaw),
    sb = Math.sin(yaw),
    cr = Math.cos(roll),
    sr = Math.sin(roll);
  const radius = Math.min(25, width * 0.047, height * 0.064);
  let fit = 1;
  function project(s: number, t: number) {
    const x = (s - 0.5) * width,
      y = (t - 0.5) * height;
    // A shallow cylindrical bend, with a travelling twist along the long
    // axis. The two free edges pass the focal plane at different times.
    const z =
      bend *
      width *
      (0.35 * ((s - 0.5) ** 2 - 0.09) +
        0.15 * (s - 0.5) * (t - 0.5) +
        0.029 * Math.sin(5 * s - 5 * u));
    const yy = ca * y - sa * z;
    const zz = sa * y + ca * z;
    const xx = cb * x + sb * zz;
    const depth = cb * zz - sb * x;
    const k = (lens - depth) / lens;
    return {
      x: cx + (fit * (cr * xx - sr * yy)) / k,
      y: cy + (fit * (sr * xx + cr * yy)) / k,
      k,
    };
  }
  // Keep the free edge in view on both portrait and ultrawide screens.
  const bounds = [project(0, 0), project(1, 0), project(0, 1), project(1, 1)];
  const xs = bounds.map((p) => p.x),
    ys = bounds.map((p) => p.y);
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys);
  fit = Math.min(1, (0.944 * w) / (right - left), (0.92 * h) / (bottom - top));
  cx = Math.max(
    0.028 * w + (cx - left) * fit,
    Math.min(cx, 0.972 * w - (right - cx) * fit),
  );
  cy = Math.max(
    0.04 * h + (cy - top) * fit,
    Math.min(cy, 0.96 * h - (bottom - cy) * fit),
  );
  const rim: string[] = [];
  function point(s: number, t: number) {
    const v = project(s, t);
    rim.push(v.x.toFixed(2) + "px " + v.y.toFixed(2) + "px");
  }
  for (let i = 0; i < 4; i++) {
    const right = i === 0 || i === 1,
      bottom = i === 1 || i === 2;
    const r = radius / width,
      q = radius / height;
    for (let j = 0; j < 28; j++) {
      const f = j / 28;
      if (i % 2 === 0)
        point(r + (1 - 2 * r) * (bottom ? 1 - f : f), bottom ? 1 : 0);
      else point(right ? 1 : 0, q + (1 - 2 * q) * (right ? f : 1 - f));
    }
    for (let j = 0; j <= 8; j++) {
      const a = ((i - 1 + j / 8) * Math.PI) / 2;
      point(
        (right ? 1 - r : r) + r * Math.cos(a),
        (bottom ? 1 - q : q) + q * Math.sin(a),
      );
    }
  }
  return {
    project,
    width,
    height,
    radius,
    bend,
    cx,
    cy,
    mask: "polygon(" + rim.join(",") + ")",
    tint: 1 - ease(progress, 0.32, 0.86),
    progress,
  };
}

const vertex = `#version 300 es
layout(location=0) in vec3 clip;
layout(location=1) in vec2 coord;
out vec2 uv;
void main(){
  gl_Position=vec4(clip.xy*clip.z,0.,clip.z);
  uv=coord;
}`;
const fragment = `#version 300 es
precision highp float;
uniform sampler2D landscape;
uniform vec2 size;
uniform float radius, bend, tint, progress;
in vec2 uv;
out vec4 color;
void main(){
  vec2 d=abs(uv-.5)*size-size*.5+radius;
  float sdf=length(max(d,0.))+min(max(d.x,d.y),0.)-radius;
  float px=max(.3,fwidth(sdf));
  float alpha=1.-smoothstep(-px*.85,px*.15,sdf);
  float textureRatio=float(textureSize(landscape,0).x)/float(textureSize(landscape,0).y);
  float ratio=size.x/size.y;
  vec2 fit=min(vec2(1.),vec2(ratio/textureRatio,textureRatio/ratio));
  vec2 pivot=vec2(mix(.797,.63,smoothstep(.72,1.48,ratio)),.47);
  vec2 st=(uv-pivot)*fit*(1.-.11*tint)+pivot;
  vec3 source=texture(landscape,st).rgb;
  float light=dot(source,vec3(.315,.565,.12));
  vec3 indigo=mix(vec3(.10,.105,.52),vec3(.83,.88,1.),smoothstep(.035,.8,light));
  float sweep=smoothstep(.02,.95,tint*1.35-.10+(uv.x-.5)*.53);
  vec3 col=mix(source,indigo,sweep);
  vec3 n=-normalize(cross(dFdx(vec3(uv,gl_FragCoord.w)),dFdy(vec3(uv,gl_FragCoord.w))));
  float reflection=pow(max(0.,dot(n,normalize(vec3(-.27,.2,1.)))),44.);
  col=col*(.85+.15*n.z)+vec3(.68,.8,1.)*.22*reflection*bend;
  col+=vec3(.85,.78,.94)*bend*.075*exp(-pow(abs(uv.x-progress*1.38+.15)*6.,2.));
  col*=1.-.27*exp(-pow(abs(uv.y-.6)*3.8,2.));
  color=vec4(col*alpha,alpha);
}`;

// The mesh lives in 3D and keeps perspective-correct texture coordinates.
// No animation loop runs when the scroll position has settled.
export function screenRenderer(
  canvas: HTMLCanvasElement,
  photo: HTMLImageElement,
) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    depth: false,
  });
  if (!gl) return;
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(shader) ?? "Invalid shader");
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program) ?? "Cannot link screen");
  gl.useProgram(program);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR,
  );
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);
  gl.generateMipmap(gl.TEXTURE_2D);
  const cols = 68,
    rows = 28;
  const vertices = new Float32Array((cols + 1) * (rows + 1) * 5);
  const indices = new Uint16Array(cols * rows * 6);
  let offset = 0;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i,
        b = a + cols + 1;
      indices.set([a, b, a + 1, b, b + 1, a + 1], offset);
      offset += 6;
    }
  const vbo = gl.createBuffer(),
    ibo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, vertices.byteLength, gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
  const size = gl.getUniformLocation(program, "size");
  const scalars = (["radius", "tint", "bend", "progress"] as const).map(
    (key) => ({ key, at: gl.getUniformLocation(program, key) }),
  );
  return {
    draw(w: number, h: number, shape: ReturnType<typeof screenShape>) {
      const dpr = Math.min(
        devicePixelRatio,
        1.75,
        Math.sqrt(2450000 / (w * h)),
      );
      const width = Math.round(w * dpr),
        height = Math.round(h * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      let n = 0;
      for (let y = 0; y <= rows; y++)
        for (let x = 0; x <= cols; x++) {
          const u = x / cols,
            v = y / rows;
          const pos = shape.project(u, v);
          vertices[n++] = (pos.x * 2) / w - 1;
          vertices[n++] = 1 - (pos.y * 2) / h;
          vertices[n++] = pos.k;
          vertices[n++] = u;
          vertices[n++] = v;
        }
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices);
      gl.uniform2f(size, shape.width, shape.height);
      for (const { key, at } of scalars) gl.uniform1f(at, shape[key]);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    },
    dispose() {
      gl.deleteBuffer(vbo);
      gl.deleteBuffer(ibo);
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    },
  };
}
