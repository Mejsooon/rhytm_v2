"use client";

import { useEffect, useRef } from "react";

import type { LandscapeTarget, Pose } from "./scenes";
import dawn from "./sky/dawn.png";
import day from "./sky/day.png";
import night from "./sky/night.png";

type Point = [number, number];

// Screen pixels per square of the landscape
const SQUARE = 4;
const FALLBACK_SKY = "#5C9FE0";
// The shader painted once per time of day (490 × 225, in the order of TIMES), for computers without a graphics card
const STILLS = [night, dawn, day];
// Night, dawn and day: the colors of the sky's top, horizon, light grass and dark grass, how visible the stars are and
// how high the sun stands
const TIMES = [
  { colors: ["#101B45", "#5A5F9E", "#3F6A52", "#10251F"], night: 0.85, sun: 0.3 },
  { colors: ["#5577C4", "#FFB48C", "#8FA866", "#274D3B"], night: 0.12, sun: 0.5 },
  { colors: ["#5C9FE0", "#FBE3C4", "#8CC76B", "#225A3A"], night: 0, sun: 0.8 },
];
// How many squares of the figure stand out above the white plate
const HEIGHT: Record<Pose, number> = { watch: 29, cover: 7, peek: 15, sleep: 26, sad: 26, wave: 36 };
// After a success the figure waves and the day breaks for this many seconds
const JOY_S = 2.6;

const VERTEX = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
// The shader of the mockup CMLoginBoard: sky, sun, three rows of clouds, five hills and ordered dithering
const FRAGMENT = `precision highp float;uniform vec2 R;uniform float N,S,W;uniform vec3 A,B,C,D,SL;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
float b2(vec2 a){a=floor(a);return fract(a.x/2.+a.y*a.y*.75);}
float by(vec2 a){return b2(a*.25)*.0625+b2(a*.5)*.25+b2(a);}
vec3 scene(vec2 u){vec2 q=vec2(u.x*R.x/R.y,u.y);float hz=.40;
vec3 k=mix(B,A,pow(smoothstep(hz-.04,.98,u.y),.75));vec3 sw=mix(B,vec3(1.,.97,.86),.62);vec2 sl=vec2(SL.x*R.x/R.y,SL.y);float d=length(q-sl);
k=mix(k,sw,exp(-d*d*7.)*.55);k=mix(k,sw,step(d,SL.z));
k+=N*step(.9965,h(floor(u*R)+3.))*smoothstep(.5,.62,u.y)*.8;
for(int i=0;i<3;i++){float f=float(i);float qx=q.x+W*(1.+f*.35);vec2 w=vec2(qx*(1.5+f*.5)+S*7.+f*4.3,u.y*(3.2+f*.8)+f*2.);float base=.50+f*.13+(fb(vec2(qx*1.7+f*9.,S+f))-.5)*.20,rise=.13+f*.03;
float ks=fb(w)+.35*fb(w*2.7+3.)-.17;float band=smoothstep(base,base+.05,u.y)*(1.-smoothstep(base+.03,base+rise+.12,u.y));
float ch=smoothstep(.50,.56,ks*.62+band*.40-.10*(1.-band))*band;float sc=fb(w+vec2(-.16,.22));
vec3 ja=mix(sw,vec3(1.),.35*(1.-N)),ci=mix(A,B,.42);k=mix(k,mix(ci,ja,smoothstep(-.10,.14,ks-sc+.03+(u.y-base)*.5)),ch*(1.-N*.62));}
for(int i=0;i<5;i++){float f=float(i),p=f/4.;float r=hz+.045-f*.098+(fb(vec2(q.x*(1.1+f*.45)+f*5.1+S*3.,f+S))-.5)*(.30-f*.03);
float dz=(.05+1.5*fb(vec2(q.x*(30.+f*6.),f*3.+S)))*(.024+.020*p)*smoothstep(.2,.6,p)*smoothstep(.50,.60,n(vec2(q.x*3.1+f*7.,S+f*2.)));r+=max(0.,dz);
if(u.y<r){float w=r-u.y;vec3 zi=mix(D,C,smoothstep(.30,.68,fb(vec2(q.x*3.+f*9.,w*(9.-f)+f))));
float pr=sin((q.x*(1.4-p*.5)+w*(2.6+f)+f)*(26.-f*3.));zi=mix(zi,mix(C,sw,.45),smoothstep(.35,.9,pr)*.45*smoothstep(.45,.6,n(vec2(q.x*1.6+f*3.,w*3.+S))));
zi=mix(zi,D*.55,step(w,dz)*step(.004,dz)*smoothstep(.3,.6,p));zi=mix(mix(B,A,.30),zi,smoothstep(-.1,.62,p+.12));
zi*=1.-.30*p*smoothstep(.0,.35,w);k=mix(zi,sw,exp(-w*46.)*.28*(1.-p));}}
return clamp(k,0.,1.);}
void main(){vec2 px=floor(gl_FragCoord.xy);vec3 k=scene((px+.5)/R);gl_FragColor=vec4(floor(k*7.+by(px))/7.,1.);}`;

const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// Null without WebGL on a graphics card: the scene then has still pictures. The processor would paint the shader so
// slowly that typing and signing in stutter.
function createSky() {
  const canvas = document.createElement("canvas");
  // The figure moves more often than the sky, so the last sky has to stay readable
  const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, failIfMajorPerformanceCaveat: true });
  // Some browsers hand out a context painted by the processor despite the flag
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  if (gl && info && /swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return null;
  }
  const program = gl?.createProgram();
  if (!gl || !program) return null;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const [size, night, seed, wind, sun] = ["R", "N", "S", "W", "SL"].map(at);
  const palette = ["A", "B", "C", "D"].map(at);

  return {
    canvas,
    isLost: () => gl.isContextLost(),
    release: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
    // `progress`: 0 night, 0.5 dawn, 1 day
    paint(width: number, height: number, progress: number, clouds: number) {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const i = progress < 0.5 ? 0 : 1;
      const u = (progress - i * 0.5) * 2;
      const [from, to] = [TIMES[i], TIMES[i + 1]];
      gl.viewport(0, 0, width, height);
      gl.uniform2f(size, width, height);
      gl.uniform1f(night, mix(from.night, to.night, u));
      gl.uniform1f(seed, 12);
      gl.uniform1f(wind, clouds);
      gl.uniform3fv(sun, [0.7, mix(from.sun, to.sun, u), 0.06]);
      palette.forEach((location, n) => {
        const end = rgb(to.colors[n]);
        gl.uniform3fv(location, rgb(from.colors[n]).map((v, m) => mix(v, end[m], u)));
      });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

// Covers the canvas with a still sky and keeps its sun over the same spot as in the shader (0.7 of the width)
function drawStill(ctx: CanvasRenderingContext2D, still: HTMLImageElement | undefined, w: number, h: number) {
  ctx.fillStyle = FALLBACK_SKY;
  ctx.fillRect(0, 0, w, h);
  if (!still?.naturalWidth) return;
  const scale = Math.max(w / still.naturalWidth, h / still.naturalHeight);
  const width = Math.round(still.naturalWidth * scale);
  const height = Math.round(still.naturalHeight * scale);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(still, Math.round((w - width) * 0.7), h - height, width, height);
}

// The figure from the same squares as the landscape: x is the left edge of the head, y its top. `hand`: 0 none, 1 and 2
// the two frames of waving.
function drawFigure(ctx: CanvasRenderingContext2D, x: number, y: number, eyes: Point, closed: boolean, hand: number) {
  const OUTLINE = "#17241C";
  const W = 26;
  const H = 24;
  const rect = (color: string, a: number, b: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + a, y + b, w, h);
  };
  const rounded = (color: string, a: number, b: number, w: number, h: number, corner: number[]) => {
    corner.forEach((n, i) => {
      rect(color, a + n, b + i, w - 2 * n, 1);
      rect(color, a + n, b + h - 1 - i, w - 2 * n, 1);
    });
    rect(color, a, b + corner.length, w, h - 2 * corner.length);
  };
  if (hand) {
    const shift = hand === 2 ? 2 : 0;
    rect(OUTLINE, 22, 27, 12, 7);
    rect(OUTLINE, 29 + shift, 13, 7, 18);
    rect("#86CFA0", 22, 28, 12, 5);
    rect("#86CFA0", 30 + shift, 14, 5, 17);
    rect("#A6DEBA", 30 + shift, 14, 2, 15);
  }
  rounded(OUTLINE, 3, 22, 20, 60, [2, 1]);
  rect("#86CFA0", 4, 24, 18, 58);
  rect("#6BBE8A", 17, 24, 5, 58);
  rect("#A6DEBA", 4, 25, 3, 57);
  rounded(OUTLINE, -1, -1, W + 2, H + 2, [4, 2, 1, 1]);
  rounded("#FCFBF8", 0, 0, W, H, [4, 2, 1, 1]);
  // Shade on the right and at the bottom of the head
  ctx.fillStyle = "#E3DDD0";
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const depth = Math.max(i - (W - 6), j - (H - 6));
      const inCorner = Math.min(i, W - 1 - i) + Math.min(j, H - 1 - j) < 4;
      if (!inCorner && (depth > 3 || (depth > 0 && (i + j) % 2 === 0))) ctx.fillRect(x + i, y + j, 1, 1);
    }
  }
  for (const left of [8, 16]) {
    if (closed) rect(OUTLINE, left + eyes[0] - 1, 12 + eyes[1], 5, 1);
    else rect(OUTLINE, left + eyes[0], 8 + eyes[1], 3, 6);
  }
}

// The landscape beside the account forms. It only watches the form: which field of the frame (`data-account`) has the
// focus and where the mouse is. The figure stands behind the white plate (`data-plate`) of the same panel.
export function LandscapeScene({ target }: { target: LandscapeTarget }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const targetRef = useRef(target);
  useEffect(() => {
    targetRef.current = target;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const panel = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !panel || !ctx) return;
    const frame = panel.closest("[data-account]");
    const plate = panel.querySelector<HTMLElement>("[data-plate]");
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

    let sky: ReturnType<typeof createSky> | undefined;
    const stills: HTMLImageElement[] = [];
    let attempts = 0;
    let triedAt = 0;
    let request = 0;
    let previous = performance.now() / 1000;
    let progress: number | null = null;
    let raised = 0;
    let eyes: Point = [0, 0];
    let mouse: Point | null = null;
    let joySince = -9;
    let lastJump = 0;
    let clouds = 0;
    let cloudsAt = 0;
    let drawnSky = "";
    let drawn = "";

    function onPointerMove(e: PointerEvent) {
      const box = canvas!.getBoundingClientRect();
      mouse = [(e.clientX - box.left) / SQUARE, (e.clientY - box.top) / SQUARE];
    }

    function tick() {
      request = requestAnimationFrame(tick);
      const width = panel!.clientWidth;
      const height = panel!.clientHeight;
      // Hidden in a narrow window
      if (!width || !height) return;
      const { progress: goal, pose: ownPose, wrong = false, jump = 0 } = targetRef.current;
      const now = performance.now() / 1000;
      const dt = Math.min(0.05, now - previous);
      previous = now;
      const still = reducedMotion.matches;
      const w = Math.ceil(width / SQUARE);
      const h = Math.ceil(height / SQUARE);
      if (canvas!.width !== w || canvas!.height !== h) {
        canvas!.width = w;
        canvas!.height = h;
        canvas!.style.width = `${w * SQUARE}px`;
        canvas!.style.height = `${h * SQUARE}px`;
        drawn = "";
      }

      if (jump !== lastJump) {
        if (jump) joySince = now;
        lastJump = jump;
      }
      const joy = now - joySince;
      const joyful = joy < JOY_S;
      const goalNow = joyful ? 1 : goal;
      progress = progress === null || still ? goalNow : mix(progress, goalNow, 1 - Math.exp(-dt * 2.2));
      if (Math.abs(progress - goalNow) < 0.002) progress = goalNow;
      if (!still && now - cloudsAt > 0.16) {
        cloudsAt = now;
        clouds += 0.0021;
      }

      const active = document.activeElement;
      const field = active instanceof HTMLInputElement && active.type !== "checkbox" && frame?.contains(active) ? active : null;
      let pose = ownPose;
      if (field && !wrong) {
        if (field.closest("[data-password]")) pose = field.type === "text" ? "peek" : "cover";
        else if (pose !== "sleep") pose = "watch";
      }
      if (joyful) pose = "wave";

      const follow = still ? 1 : 1 - Math.exp(-dt * 11);
      raised = mix(raised, HEIGHT[pose], follow);
      const plateTop = Math.floor((plate?.offsetTop ?? height) / SQUARE);
      const x = Math.min(w - 44, Math.floor((plate?.offsetWidth ?? width) / SQUARE) - 48);
      const hop = !still && joy < 1.9 ? Math.abs(Math.sin((joy * Math.PI) / 0.62)) * 14 * Math.exp(-joy * 0.7) : 0;
      const shake = !still && wrong && pose === "sad" && now % 4 < 0.5 ? Math.round(Math.sin(now * 26) * 1.6) : 0;
      const y = Math.round(plateTop - raised - hop);

      // The eyes: towards the active field, then the mouse, and by default the form
      const [lookX, lookY]: Point = field ? [-200, 40] : mouse ? [mouse[0] - x - 13, mouse[1] - y - 12] : [-60, 14];
      const distance = Math.hypot(lookX, lookY) || 1;
      const look: Point = pose === "sad" ? [-1, 3] : [clamp(lookX / distance, -1, 1) * 3, clamp(lookY / distance, -1, 1) * 2];
      eyes = [mix(eyes[0], look[0], follow), mix(eyes[1], look[1], follow)];
      const eyesNow: Point = [Math.round(eyes[0]), Math.round(eyes[1])];
      const closed = pose === "sleep" || pose === "cover" || (!still && now % 4.3 < 0.13);
      const hand = pose === "wave" ? (still ? 1 : 1 + (Math.floor(now * 4) % 2)) : 0;

      // Nothing is drawn while the picture stays the same
      const skyKey = [progress.toFixed(3), clouds.toFixed(4), w, h].join();
      const key = [skyKey, x, y, shake, eyesNow, closed, hand].join();
      if (key === drawn) return;
      drawn = key;
      // The browser can take the context away (sleep, too many tabs); a few tries, 2 s apart
      if (sky === undefined || ((!sky || sky.isLost()) && attempts < 3 && now - triedAt > 2)) {
        attempts++;
        triedAt = now;
        const first = sky === undefined;
        sky = createSky();
        // No graphics card from the start: further tries would only cost time
        if (first && !sky) attempts = 3;
        drawnSky = "";
      }
      if (sky && !sky.isLost()) {
        if (skyKey !== drawnSky) sky.paint(w, h, progress, clouds);
        drawnSky = skyKey;
        ctx!.drawImage(sky.canvas, 0, 0);
      } else {
        const time = Math.round(progress * 2);
        if (!stills[time]) {
          stills[time] = new Image();
          stills[time].onload = () => {
            drawn = "";
          };
          stills[time].src = STILLS[time].src;
        }
        drawStill(ctx!, stills[time], w, h);
      }
      drawFigure(ctx!, x + shake, y, eyesNow, closed, hand);
    }

    addEventListener("pointermove", onPointerMove);
    tick();
    return () => {
      cancelAnimationFrame(request);
      removeEventListener("pointermove", onPointerMove);
      sky?.release();
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="absolute bottom-0 left-0 block size-full [image-rendering:pixelated]" />;
}
