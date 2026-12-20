// Y points up. The camera and the lane between the hills follow the same
// curve in X/Z. The sky, hills, blades and drifting seeds share one lens.
export function lane(z: number) {
  return 2.3 * Math.sin(z * 0.123);
}
export function pose(p: number, aspect: number, px: number, py: number) {
  const z = p * 62;
  return {
    x: lane(z) + px * 0.24,
    y:
      1.55 +
      2.75 * (1 - Math.min(1, p * 4)) ** 2 +
      0.42 * Math.sin(p * 13) +
      1.5 * p ** 7,
    z,
    yaw: 0.21 * Math.cos(z * 0.123) + px * 0.037,
    pitch: -0.06 - 0.19 * (1 - p) ** 8 + 0.055 * Math.sin(p * 14) + py * 0.034,
    roll: -0.128 * Math.sin(p * 12.56) * Math.sin(p * Math.PI) + px * 0.023,
    lens: 0.83 - 0.17 * Math.sin(p * Math.PI) + (aspect < 0.85 ? -0.13 : 0),
    aspect,
  };
}
export type Pose = ReturnType<typeof pose>;

const shared = `
precision highp float;
uniform vec3 eye,angle;
uniform float aspect,lens,time,beat;
mat2 rot(float a){float s=sin(a),c=cos(a);return mat2(c,s,-s,c);}
float hash(float n){
 uint v=uint(n*127.+.5)*747796405u+2891336453u;
 uint word=((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
 return float((word>>22u)^word) / 4294967295.;
}
float lane(float z){return 2.3*sin(z*.123);}
float terrain(float x,float z){
 float lateral=abs(x-lane(z));
 float side=smoothstep(.6,7.,lateral);
 return .29*sin(.43*z+.4*x)+side*(1.7+.9*sin(.42*x+.25*z)+.5*cos(z*.66+.15*x))+.24*cos(z*.16-x*.7);
}
vec4 project(vec3 world){
 vec3 v=world-eye;
 v.xz=rot(angle.x)*v.xz;
 v.yz=rot(angle.y)*v.yz;
 v.xy=rot(angle.z)*v.xy;
 return vec4(v.x*lens*2./aspect,v.y*lens*2.,v.z*1.001-.16,v.z);
}
`;
const skyVS = `#version 300 es
out vec2 screen;
void main(){
 screen=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;
 gl_Position=vec4(screen,1.,1.);
}`;
const skyFS = `#version 300 es
${shared}
in vec2 screen;
out vec4 color;
float ridge(float x){
 return sin(x*7.8)*.028+sin(x*17.)*.019+cos(x*29.)*.012+cos(x*55.3)*.008+sin(x*122.)*.0025+sin(x*256.)*.0017;
}
void main(){
 vec3 ray=vec3(screen.x*aspect,screen.y,2.*lens);
 ray.xy=rot(-angle.z)*ray.xy;
 ray.yz=rot(-angle.y)*ray.yz;
 ray.xz=rot(-angle.x)*ray.xz;
 vec2 uv=ray.xy/max(.001,ray.z);
 float alt=uv.y;
 float sun=length(uv-vec2(.035,.146));
 float h=clamp(alt*1.42,0.,1.);
 vec3 col=mix(vec3(.99,.39,.145),vec3(.195,.242,.337),smoothstep(.0,.49,alt));
 col=mix(col,vec3(.025,.078,.123),h*h);
 float cloud=sin(alt*34.+sin(uv.x*5.+time*.018)*.4+sin(uv.x*19.+alt*105.)*.16)*.5+.5;
 col+=vec3(.11,.043,.024)*cloud*cloud*(1.-smoothstep(.08,.48,abs(alt-.2)));
 col+=vec3(.6,.39,.085)*exp(-sun*3.2)+vec3(.45,.235,.086)*exp(-sun*10.);
 col=mix(col,vec3(1.,.94,.74),1.-smoothstep(.081,.083,sun));
 // The skyline is bounded. Most pixels never need the ridge harmonics.
 if(alt < .195) for(int i=0;i<4;i++){
   float f=float(i);
   float x=uv.x+f*3.82+eye.x*.003+eye.z*(.0004+.0008*f);
   float edge=.075-.033*f;
   if (abs(alt - edge)<.107) edge+=ridge(x)+sin(uv.x*4.+f*2.)*.025;
   vec3 m=mix(vec3(.475,.226,.206),vec3(.055,.102,.111),f/3.);
   m+=vec3(.52,.17,.028)*exp(-abs(uv.x)*4.-f*.46);
   col=mix(col,m,1.-smoothstep(edge,edge+.003,alt));
 }
 col+=vec3(.32,.09,.024)*exp(-sun*6.);
 col+=.016*(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5)-.5);
 color=vec4(col,1.);
}`;

const worldVS = `#version 300 es
${shared}
uniform int layer;
out vec3 tint;
out float depth;
out float height;
void main(){
 // One long strip per pass. Duplicate the first and last vertices to
 // separate blades without a draw call per blade on software renderers.
 int stride=layer==0?224:10;
 float id=float(gl_VertexID/stride);
 int i=clamp(gl_VertexID%stride-1,0,stride-3);
 float t=float(i/2)/3.;
 float side=float(i%2)-.5;
 float seed=hash(id+128.);
 float r=hash(id+18.55);
 float z=eye.z+mod(hash(id+957.)*41.-eye.z,41.)-1.5;
 float spread=min(1.,aspect*1.24);
 float x=lane(z)+(r-.5)*17.*spread;
 float d=abs(x-lane(z));
 float y=terrain(x,z);
 float glint=pow(max(0.,cos(x*.58+z*.44+sin(z*.5)+time*.67)),4.);
 vec3 world=vec3(x,y,z);
 if(layer==0){
   // Triangle strips join the travel lane to the two slopes.
   x=(float(i/2)/110.-.5)*31.;
   z=eye.z+id*.22+float(i%2)*.22-1.5;
   world=vec3(x,terrain(x,z)-.035,z);
   tint=mix(vec3(.033,.065,.063),vec3(.06,.086,.072),smoothstep(0.,4.,abs(x-lane(z))));
 }else if(layer==1){
   float rise=smoothstep(.08,1.45,d);
   float stalk=(.16+.95*rise)*(.29+seed*.73+.1*glint+beat*.13);
   float wind=.19*sin(z*1.25+x*.85+time*1.42)+.12*sin(2.4*x-z*.68+time*.76)+.09+seed*.11;
   world.x+=side*(.034+.068*seed)*(1.-t*.94)+stalk*t*t*wind;
   world.y+=stalk*t;
   world.x+=t*t*.26*(seed-.4)+t*.12*sin(id);
   world.z+=stalk*t*t*(.2+.17*r);
   float copper=sin(z*.4+.33*x+sin(x*.47))* .5+.5;
   vec3 tip=mix(vec3(.13,.33,.29),vec3(.98,.48,.116),copper);
   float forward=exp(-abs((x-eye.x)/max(.5,z-eye.z)-.035)*3.);
   tip+=vec3(1.,.63,.2)*(.23*forward+glint*.42+beat*.14);
   tint=mix(vec3(.035,.057,.052),tip*(.33+.67*seed),t*t*.92);
   if(t>.9 && seed>.91)tint+=vec3(.82,.54,.24)*(.23+glint*.8);
 }else{
   float rad=(.006+seed*.025)*smoothstep(1.,5.,z-eye.z);
   world+=vec3(sin(time*.44+id)*.6,hash(id+.71)*5.8+.15*sin(time*.8+id),0.);
   world.xy+=vec2(side,t-.5)*rad;
   tint=vec3(1.,.72,.38)*(.72+.4*sin(id+time));
 }
 depth=world.z-eye.z;
 height=world.y;
 gl_Position=project(world);
}`;
const worldFS = `#version 300 es
precision highp float;
in vec3 tint;
in float depth;
in float height;
out vec4 color;
void main(){
 float fog=smoothstep(2.,41.,depth);
 vec3 haze=mix(vec3(.075,.108,.11),vec3(.75,.29,.125),clamp((height+.8)*.22,0.,1.));
 vec3 col=mix(tint,haze,fog*.82);
 col+=.013*(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5)-.5);
 col+=vec3(.28,.09,.015)*pow(max(depth/40.,0.),1.7);
 color=vec4(col,1.);
}`;

export function meadow(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    powerPreference: "low-power",
    depth: true,
  });
  if (!gl) return;
  function program(vertex: string, fragment: string) {
    const p = gl!.createProgram()!;
    for (const [shaderType, src] of [
      [gl!.VERTEX_SHADER, vertex],
      [gl!.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl!.createShader(shaderType)!;
      gl!.shaderSource(shader, src);
      gl!.compileShader(shader);
      if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS))
        throw Error(
          gl!.getShaderInfoLog(shader) ?? "Shader compilation failed",
        );
      gl!.attachShader(p, shader);
      gl!.deleteShader(shader);
    }
    gl!.linkProgram(p);
    if (!gl!.getProgramParameter(p, gl!.LINK_STATUS))
      throw Error(gl!.getProgramInfoLog(p) ?? "Scene link failed");
    const u = (key: string) => gl!.getUniformLocation(p, key);
    const eye = u("eye"),
      angle = u("angle"),
      aspect = u("aspect"),
      lens = u("lens"),
      t = u("time"),
      beat = u("beat");
    return {
      p,
      layer: u("layer"),
      begin(camera: Pose, time: number, energy: number) {
        gl!.useProgram(p);
        gl!.uniform3f(eye, camera.x, camera.y, camera.z);
        gl!.uniform3f(angle, camera.yaw, camera.pitch, camera.roll);
        gl!.uniform1f(aspect, camera.aspect);
        gl!.uniform1f(lens, camera.lens);
        gl!.uniform1f(t, time);
        gl!.uniform1f(beat, energy);
      },
    };
  }
  const sky = program(skyVS, skyFS),
    world = program(worldVS, worldFS);
  const renderer = gl.getExtension("WEBGL_debug_renderer_info");
  const software =
    renderer &&
    /swiftshader|llvmpipe/i.test(
      gl.getParameter(renderer.UNMASKED_RENDERER_WEBGL),
    );
  const quality = software ? 0.55 : 1;
  let fence: WebGLSync | null = null;
  let last = 0;
  return {
    draw(camera: Pose, time: number, energy: number, w: number, h: number) {
      // Bound queued GPU work during wheel bursts; a busy GPU can finish
      // its last frame instead of accumulating stale camera positions.
      if (fence) {
        if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return;
        gl.deleteSync(fence);
        fence = null;
      }
      const now = performance.now();
      if (software && now - last < 42) return;
      last = now;
      const dpr =
        Math.min(devicePixelRatio, 1.6, Math.sqrt(1850000 / (w * h))) * quality;
      const width = Math.round(w * dpr),
        height = Math.round(h * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      sky.begin(camera, time, energy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      world.begin(camera, time, energy);
      gl.uniform1i(world.layer, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 224 * 190);
      gl.uniform1i(world.layer, 1);
      const count = Math.floor(
        (software ? 16500 : 76000) * Math.min(1, 0.45 + camera.aspect * 0.6),
      );
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 10 * count);
      gl.uniform1i(world.layer, 2);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 10 * 650);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    },
    dispose() {
      if (fence) gl.deleteSync(fence);
      gl.deleteProgram(sky.p);
      gl.deleteProgram(world.p);
    },
  };
}
