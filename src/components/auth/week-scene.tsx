"use client";

// Tydzień w 3D z ludzikiem (CMLoginBoard, wariant „tydzien”): płótno na całym panelu, przeniesione z makiety.
// `target` to cel sceny; wysokości i kolory dochodzą do niego sprężyście, ludzik patrzy za kursorem i na aktywne pole.
import { useEffect, useRef } from "react";

import type { Pose, WeekTarget } from "./scenes";

type Point = [number, number];
type Rgb = [number, number, number];

const ROWS: [string, Rgb][] = [
  ["Trening", [243, 160, 111]],
  ["Sen", [143, 163, 240]],
  ["Skupienie", [237, 203, 107]],
  ["Nawyki", [134, 207, 160]],
];
const DAYS = ["Pn", "Wt", "Śr", "Cz", "Pt", "Sb", "Nd"];
// Rzut: przesunięcie na ekranie o jeden dzień, o jeden rząd i wysokość klocka
const DAY_VEC: Point = [76, -34];
const ROW_VEC: Point = [37, 58];
const BLOCK_H = 67;
const WHITE = "#FAFAF8";
const NIGHT = "#1D3527";
const GREY: Rgb = [58, 61, 66];
const ENVELOPE: Rgb = [250, 250, 248];

// Biodro, pochylenie, głowa, dłonie od barku (x, y w dół), stopy, oczy; jednostka = wzrost
const POSES: Record<Pose, number[]> = {
  stoi: [0.565, 0.05, 0, 0.07, 0.33, -0.05, 0.33, 0.06, 0, -0.07, 0, 1],
  siedzi: [0.1, -0.1, 0.06, 0.2, 0.26, -0.2, 0.26, 0.3, -0.2, 0.22, -0.22, 1],
  zakrywa: [0.55, 0.02, 0, 0.11, -0.2, 0.01, -0.19, 0.06, 0, -0.07, 0, 1],
  zerka: [0.55, 0.06, -0.06, 0.17, -0.06, -0.02, -0.19, 0.06, 0, -0.07, 0, 1.15],
  macha: [0.57, -0.02, -0.08, 0.27, -0.2, -0.06, 0.33, 0.06, 0, -0.07, 0, 1],
  smutny: [0.53, 0.26, 0.26, 0.1, 0.34, 0.04, 0.34, 0.06, 0, -0.07, 0, 0.8],
  radosc: [0.6, -0.04, -0.1, 0.2, -0.3, -0.18, -0.3, 0.12, 0, -0.12, 0, 1.3],
  mysli: [0.56, 0.04, 0.06, 0.16, -0.04, 0.02, 0.3, 0.06, 0, -0.07, 0, 1],
  czeka: [0.1, 0.16, 0.22, 0.16, 0.2, 0.06, 0.2, 0.3, -0.2, 0.22, -0.22, 0.8],
};
const HEAD = "M13,6.5C13,12.92 12.92,13 6.5,13C0.08,13 0,12.92 0,6.5C0,0.08 0.08,0 6.5,0C12.92,0 13,0.08 13,6.5Z";

const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const css = (c: Rgb, m: number) => `rgb(${c.map((v) => Math.round(v * m)).join()})`;
const grid = (v: number) => ROWS.map(() => DAYS.map(() => v));

// Staw: kolano albo łokieć między punktami A i B przy długościach l1 i l2
function joint(a: Point, b: Point, l1: number, l2: number, sign: number): [Point, Point] {
  let dx = b[0] - a[0];
  let dy = b[1] - a[1];
  let d = Math.hypot(dx, dy) || 0.001;
  const max = (l1 + l2) * 0.999;
  if (d > max) {
    dx *= max / d;
    dy *= max / d;
    d = max;
  }
  const angle = Math.atan2(dy, dx) + Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)) * sign;
  return [
    [a[0] + l1 * Math.cos(angle), a[1] + l1 * Math.sin(angle)],
    [a[0] + dx, a[1] + dy],
  ];
}

export function WeekScene({ target, className }: { target: WeekTarget; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const targetRef = useRef(target);
  useEffect(() => {
    targetRef.current = target;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const head = new Path2D(HEAD);
    const rootStyle = getComputedStyle(document.documentElement);
    // next/font nadaje krojom własne nazwy, więc bierzemy je ze zmiennych
    const sans = rootStyle.getPropertyValue("--font-dm-sans").trim() || "sans-serif";
    const mono = rootStyle.getPropertyValue("--font-geist-mono").trim() || "monospace";

    const s = {
      heights: grid(0),
      speeds: grid(0),
      colors: grid(1),
      wantedHeights: grid(-1),
      wantedColors: grid(1),
      startAt: grid(0),
      pose: [...POSES.stoi],
      facing: -1,
      eye: [0, 0] as Point,
      at: [2, 2] as Point,
      from: [2, 2] as Point,
      goal: null as Point | null,
      hop: 9,
      mouse: null as Point | null,
      wave: -9,
      jump: 0,
    };
    let ox = 0;
    let oy = 0;
    let before = performance.now() / 1000;
    let frame = 0;

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      s.mouse = [e.clientX - r.left, e.clientY - r.top];
    };
    // Przy ograniczonym ruchu ludzik nie śledzi kursora
    if (!still) window.addEventListener("pointermove", onMove);

    const project = (x: number, y: number, z: number): Point => [
      ox + x * DAY_VEC[0] + y * ROW_VEC[0],
      oy + x * DAY_VEC[1] + y * ROW_VEC[1] - z * BLOCK_H,
    ];

    const face = (points: Point[], color: string) => {
      ctx.beginPath();
      points.forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q)));
      ctx.closePath();
      ctx.fillStyle = ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.fill();
    };

    const block = (x: number, y: number, z: number, color: Rgb, alpha: number) => {
      const g = 0.07;
      const [a, b, c, d] = [x + g, x + 1 - g, y + g, y + 1 - g];
      ctx.globalAlpha = alpha;
      if (z > 0.02) {
        face([project(a, d, 0), project(b, d, 0), project(b, d, z), project(a, d, z)], css(color, 0.8));
        face([project(a, c, 0), project(a, d, 0), project(a, d, z), project(a, c, z)], css(color, 0.62));
      }
      face([project(a, c, z), project(b, c, z), project(b, d, z), project(a, d, z)], css(color, 1));
      ctx.globalAlpha = 1;
    };

    // Rysunek na wierzchu klocka, w jego perspektywie
    const onTop = (x: number, y: number, z: number, draw: () => void) => {
      const [px, py] = project(x + 0.5, y + 0.5, z);
      ctx.save();
      ctx.transform(DAY_VEC[0] / 100, DAY_VEC[1] / 100, ROW_VEC[0] / 100, ROW_VEC[1] / 100, px, py);
      draw();
      ctx.restore();
    };

    const person = (x: number, y: number, size: number, facing: number, pose: number[], covers: boolean, t: number) => {
      const [hipY, lean, headTilt, rx, ry, lx, ly, ax, ay, bx, by, eyes] = pose;
      const hip: Point = [0, hipY];
      const up: Point = [Math.sin(lean), Math.cos(lean)];
      const shoulder: Point = [up[0] * 0.235, hipY + up[1] * 0.235];
      const headAt: Point = [shoulder[0] + up[0] * 0.09 + 0.012, shoulder[1] + up[1] * 0.09 + 0.075];
      const rightArm = joint(shoulder, [shoulder[0] + rx, shoulder[1] - ry], 0.18, 0.18, -1);
      const leftArm = joint(shoulder, [shoulder[0] + lx, shoulder[1] - ly], 0.18, 0.18, -1);
      const rightLeg = joint(hip, [ax, ay + 0.035], 0.28, 0.275, 1);
      const leftLeg = joint(hip, [bx, by + 0.035], 0.28, 0.275, 1);
      const outline = "#0B0B0C";

      const line = (points: Point[], width: number, color: string) => {
        ctx.beginPath();
        points.forEach((q, i) => (i ? ctx.lineTo(q[0], -q[1]) : ctx.moveTo(q[0], -q[1])));
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
      };
      // Z `o` rysuje sam obrys, bez niego wypełnienie
      const limbs = (o?: string) => {
        const g = o ? 0.03 : 0;
        line([shoulder, ...leftArm], 0.078 + g, o ?? "#3F7350");
        line([hip, ...leftLeg], 0.092 + g, o ?? "#3F7350");
        line([leftLeg[1], [leftLeg[1][0] + 0.065, leftLeg[1][1] - 0.006]], 0.07 + g, o ?? "#3F7350");
        line([hip, ...rightLeg], 0.092 + g, o ?? WHITE);
        line([rightLeg[1], [rightLeg[1][0] + 0.065, rightLeg[1][1] - 0.006]], 0.07 + g, o ?? WHITE);
        line([[hip[0], hip[1] + 0.03], [shoulder[0], shoulder[1] - 0.02]], 0.2 + g, o ?? "#86CFA0");
      };
      const drawHead = (o?: string) => {
        ctx.save();
        ctx.translate(headAt[0], -headAt[1] - 0.02);
        ctx.rotate(headTilt);
        ctx.scale(0.25 / 13, 0.25 / 13);
        ctx.translate(-6.5, -6.5);
        if (o) {
          ctx.strokeStyle = o;
          ctx.lineWidth = 1.6;
          ctx.stroke(head);
        }
        ctx.fillStyle = WHITE;
        ctx.fill(head);
        if (!o) {
          const blink = !still && (t * 0.43) % 1 < 0.035 ? 0.12 : 1;
          ctx.fillStyle = NIGHT;
          for (const ex of [5.6, 9.2]) {
            ctx.beginPath();
            ctx.ellipse(ex + s.eye[0] * facing, 6.4 + s.eye[1], 0.85, 1.35 * eyes * blink, 0, 0, 7);
            ctx.fill();
          }
        }
        ctx.restore();
      };

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size * facing, size);
      ctx.lineCap = ctx.lineJoin = "round";
      limbs(outline);
      drawHead(outline);
      line([shoulder, ...rightArm], 0.108, outline);
      limbs();
      drawHead();
      if (covers) line([shoulder, ...leftArm], 0.078, "#5FA57A");
      line([shoulder, ...rightArm], 0.078, "#BFE6CB");
      ctx.restore();
    };

    const draw = () => {
      frame = requestAnimationFrame(draw);
      const c = targetRef.current;
      const t = performance.now() / 1000;
      const dt = Math.min(0.05, t - before);
      before = t;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      // Panel schowany w wąskim oknie
      if (!width || !height) return;
      const dpr = Math.min(2, devicePixelRatio || 1);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      const scale = Math.min(width / 840, height / 900, 1.25);
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
      const W = width / scale;
      const H = height / scale;
      ctx.clearRect(0, 0, W, H);
      ox = W / 2 - 300;
      oy = H * 0.64;

      const jump = c.jump ?? 0;
      if (jump !== s.jump) {
        if (jump) s.wave = t;
        s.jump = jump;
      }
      if (c.celebrate && t - s.wave > 3.6) s.wave = t;
      const sinceWave = t - s.wave;

      for (let r = 0; r < 4; r++)
        for (let d = 0; d < 7; d++) {
          const h = c.heights[r][d];
          const k = c.colors[r][d];
          if (h !== s.wantedHeights[r][d] || k !== s.wantedColors[r][d]) {
            s.wantedHeights[r][d] = h;
            s.wantedColors[r][d] = k;
            // Klocki ruszają po kolei; cyfry kodu od razu
            s.startAt[r][d] = t + (c.code !== undefined ? 0 : 0.08 + d * 0.045 + r * 0.03);
          }
          if (still) {
            s.heights[r][d] = h;
            s.colors[r][d] = k;
            continue;
          }
          if (t < s.startAt[r][d]) continue;
          let goal = h;
          if (sinceWave < 1.6 && goal > 0)
            goal += 0.45 * Math.max(0, Math.sin((sinceWave * 3.2 - (d + r) * 0.22) * Math.PI)) * Math.exp(-sinceWave * 1.2);
          s.speeds[r][d] += ((goal - s.heights[r][d]) * 190 - s.speeds[r][d] * 19) * dt;
          s.heights[r][d] += s.speeds[r][d] * dt;
          if (s.heights[r][d] < 0) {
            s.heights[r][d] = 0;
            s.speeds[r][d] = 0;
          }
          s.colors[r][d] = mix(s.colors[r][d], k, 1 - Math.exp(-dt * 7));
        }

      // Podłoga wokół tygodnia gaśnie ku krawędziom
      for (let d = 11; d >= -5; d--)
        for (let r = -6; r < 9; r++) {
          if (d >= 0 && d < 7 && r >= 0 && r < 4) continue;
          const q = Math.hypot((d - 3) / 7, (r - 1.5) / 5);
          if (q < 1.3) block(d, r, 0, [21, 22, 24], clamp(1.25 - q, 0, 0.9));
        }

      // Ludzik: pozycja (przeskok łukiem), poza, wzrok
      if (c.position[0] !== s.goal?.[0] || c.position[1] !== s.goal?.[1]) {
        s.from = s.goal ? [...s.at] : c.position;
        s.hop = s.goal ? 0 : 9;
        s.goal = c.position;
      }
      s.hop += dt;
      const hop = still ? 1 : clamp(s.hop / 0.34, 0, 1);
      s.at = [mix(s.from[0], c.position[0], hop), mix(s.from[1], c.position[1], hop)];
      const day = Math.round(s.at[0]);
      const row = Math.round(s.at[1]);
      const under = s.heights[row]?.[day] || 0;

      // Pole, w którym jest kursor; hasło poznajemy po znaczniku data-haslo na ramce pola
      const active = document.activeElement;
      const field = active instanceof HTMLInputElement && canvas.closest("[data-konto]")?.contains(active) ? active : null;
      const password = field?.closest("[data-haslo]") != null;
      let pose = c.pose;
      if (password && !c.wrong) pose = field?.type === "text" ? "zerka" : "zakrywa";
      else if (field && !c.wrong && pose !== "macha") pose = "mysli";
      if (sinceWave < 2.4) pose = "radosc";
      const ease = still ? 1 : 1 - Math.exp(-dt * 13);
      s.pose = s.pose.map((v, i) => mix(v, POSES[pose][i], ease));
      const shown = [...s.pose];
      if (!still) {
        shown[0] += 0.006 * Math.sin(t * 2.1);
        if (pose === "macha") shown[3] += 0.07 * Math.sin(t * 9);
        if (pose === "smutny") shown[2] += 0.05 * Math.sin(t * 2.4);
      }
      const [lx, ground] = project(s.at[0] + 0.5, s.at[1] + 0.5, under);
      const ly = ground - Math.sin(hop * Math.PI) * 46;
      const look: Point = field
        ? [-400, password ? 20 : -60]
        : s.mouse
          ? [s.mouse[0] / scale - lx, s.mouse[1] / scale - (ly - 120)]
          : [-200, 30];
      const far = Math.hypot(...look) || 1;
      const side = look[0] < -30 ? -1 : look[0] > 30 ? 1 : Math.sign(s.facing) || 1;
      s.facing = still ? side : mix(s.facing, side, 1 - Math.exp(-dt * 12));
      const facing = Math.abs(s.facing) < 0.35 ? 0.35 * Math.sign(s.facing || 1) : s.facing;
      s.eye = [
        mix(s.eye[0], clamp(look[0] / far, -1, 1) * 1.15, ease),
        mix(s.eye[1], clamp(look[1] / far, -1, 1) * 0.9, ease),
      ];
      const lift = sinceWave < 1.9 && !still ? Math.abs(Math.sin((sinceWave * Math.PI) / 0.62)) * 70 * Math.exp(-sinceWave * 0.7) : 0;
      const drawPerson = () => {
        ctx.fillStyle = "rgba(0,0,0,.28)";
        ctx.beginPath();
        ctx.ellipse(lx, ground + 3, 24 - lift * 0.12, 9 - lift * 0.05, 0, 0, 7);
        ctx.fill();
        person(lx, ly - lift, 186, facing, shown, pose === "zakrywa" || pose === "zerka", t);
      };
      // Siedzący i skaczący ludzik jest przed wszystkimi klockami, stojący za klockami bliższych rzędów
      const last = pose === "siedzi" || pose === "czeka" || hop < 1 || day > 6 || day < 0;

      for (let d = 6; d >= 0; d--)
        for (let r = 0; r < 4; r++) {
          const z = s.heights[r][d];
          const letter = c.envelope?.[0] === d && c.envelope[1] === r;
          const base = letter ? ENVELOPE : c.code !== undefined && r === 2 ? ROWS[d % 4][1] : ROWS[r][1];
          const color: Rgb = z > 0.03 ? (base.map((v, i) => mix(GREY[i], v, letter ? 1 : s.colors[r][d])) as Rgb) : [30, 32, 35];
          block(d, r, z, color, 1);
          const digit = r === 2 && d < 6 ? c.code?.[d] : undefined;
          if (digit && z > 0.2)
            onTop(d, r, z, () => {
              ctx.fillStyle = s.colors[r][d] > 0.5 ? "#0B0B0C" : "#C9CACD";
              ctx.font = `600 62px ${mono}`;
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(digit, 0, 4);
            });
          if (letter && z > 0.2)
            onTop(d, r, z, () => {
              ctx.strokeStyle = c.oldEnvelope ? "#8A8A86" : NIGHT;
              ctx.lineWidth = 6;
              ctx.lineJoin = "round";
              ctx.strokeRect(-28, -19, 56, 38);
              ctx.beginPath();
              ctx.moveTo(-28, -19);
              ctx.lineTo(0, 5);
              ctx.lineTo(28, -19);
              ctx.stroke();
            });
          if (!last && d === day && r === row) drawPerson();
        }
      if (last) drawPerson();

      if (c.code === undefined) {
        ctx.font = `500 19px ${sans}`;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ROWS.forEach(([name], r) => {
          const [x, y] = project(-0.18, r + 0.55, 0);
          ctx.fillStyle = `rgba(250,250,248,${s.wantedHeights[r].some((v) => v > 0) ? 0.8 : 0.58})`;
          ctx.fillText(name, x, y);
        });
        ctx.textAlign = "center";
        DAYS.forEach((name, d) => {
          const [x, y] = project(d + 0.5, 4.42, 0);
          ctx.fillStyle = d === 2 ? WHITE : "rgba(250,250,248,.6)";
          ctx.fillText(name, x, y);
        });
      }
    };
    // requestAnimationFrame sam staje, gdy karta jest schowana
    draw();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className={className} />;
}
