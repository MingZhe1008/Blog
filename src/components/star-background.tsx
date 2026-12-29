"use client";

import * as random from "maath/random";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { Euler, Matrix4 } from "three";

// The sky is one point cloud. Keep its camera, rotation and antialiasing
// without shipping a scene renderer and a second React reconciler on entry.
const vertex = `#version 300 es
in vec3 position;
uniform mat4 projectionMatrix, modelViewMatrix;
uniform float scale;
void main() {
  vec4 p = modelViewMatrix * vec4(position, 1.);
  gl_Position = projectionMatrix * p;
  gl_PointSize = .002 * (scale / -p.z);
}`;

const fragment = `#version 300 es
precision highp float;
uniform float archiveWidth;
out vec4 color;
void main() {
  vec2 uv = gl_PointCoord * 2. - 1.;
  float r = dot(uv, uv);
  float delta = fwidth(r);
  float alpha = 1. - smoothstep(1. - delta, 1. + delta, r);
  // The archive's symmetric 100% / 60% / 40% fade, evaluated only on stars.
  if (archiveWidth > 0.) {
    float x = .5 - abs(gl_FragCoord.x / archiveWidth - .5);
    alpha *= 1. - .4 * min(x / .2, 1.) - .2 * clamp((x - .2) / .14, 0., 1.);
  }
  // The previous white PointMaterial after tone mapping and sRGB conversion.
  color = vec4(vec3(222. / 255.), alpha);
}`;

function programFor(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  if (!program) return;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      gl.deleteProgram(program);
      return;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  gl.deleteProgram(program);
}

export function StarsCanvas() {
  const sky = useRef<HTMLCanvasElement>(null);
  const path = usePathname();
  const archive = useRef(false);
  useLayoutEffect(() => { archive.current = path === "/articles"; }, [path]);

  useEffect(() => {
    const canvas = sky.current!;
    const gl = canvas.getContext("webgl2", {
      alpha: true, antialias: false, depth: false, powerPreference: "low-power",
    });
    if (!gl) return;
    const points = random.inSphere(new Float32Array(5000), { radius: 1.2 });
    const rotation = new Euler();
    const group = new Matrix4().makeRotationZ(Math.PI / 4).setPosition(0, 0, -1);
    const view = new Matrix4();
    const projection = new Matrix4();

    function start() {
      if (!gl) return;
      const program = programFor(gl);
      if (!program) return;
      const buffer = gl.createBuffer();
      if (!buffer) {
        gl.deleteProgram(program);
        return;
      }
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, "position");
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const project = gl.getUniformLocation(program, "projectionMatrix");
      const model = gl.getUniformLocation(program, "modelViewMatrix");
      const scale = gl.getUniformLocation(program, "scale");
      const archiveWidth = gl.getUniformLocation(program, "archiveWidth");
      const resize = () => {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h) return;
        const ratio = Math.max(1, Math.min(1.5, window.devicePixelRatio));
        const width = Math.floor(w * ratio), height = Math.floor(h * ratio);
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        gl.viewport(0, 0, canvas.width, canvas.height);
        const top = .1 * Math.tan(75 * Math.PI / 360);
        const right = top * w / h;
        projection.makePerspective(-right, right, top, -top, .1, 1000);
        gl.uniformMatrix4fv(project, false, projection.elements);
        gl.uniform1f(scale, h * ratio / 2);
      };
      const observer = new ResizeObserver(resize);
      observer.observe(canvas);
      resize();
      let previous = 0;
      let frame = 0;
      const draw = (now: number) => {
        const delta = previous ? (now - previous) / 1000 : 0;
        previous = now;
        rotation.x -= delta / 10;
        rotation.y -= delta / 15;
        view.makeRotationFromEuler(rotation).premultiply(group);
        gl.uniformMatrix4fv(model, false, view.elements);
        gl.uniform1f(archiveWidth, archive.current ? canvas.width : 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.POINTS, 0, Math.floor(points.length / 3));
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
      return () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
      };
    }

    let dispose = start();
    function lost(event: Event) {
      event.preventDefault();
      dispose?.();
      dispose = undefined;
    }
    function restore() { dispose = start(); }
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restore);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restore);
      dispose?.();
    };
  }, []);

  return (
    <div className="star-background" aria-hidden="true">
      <div className="star-background__canvas">
        <canvas ref={sky} style={{ width: "100%", height: "100%", display: "block" }} />
      </div>
    </div>
  );
}
