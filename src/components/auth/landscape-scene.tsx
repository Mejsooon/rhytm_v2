"use client";

import { useEffect, useRef } from "react";

import { figure, landscape, paint } from "@/components/brand/line-art";
import type { LandscapeTarget, Pose } from "./scenes";

type Point = [number, number];

// Screen pixels per unit of the drawing
const UNIT = 4;
// How many units of the figure stand out above the white plate
const HEIGHT: Record<Pose, number> = { watch: 29, cover: 7, peek: 15, sleep: 26, sad: 26, wave: 36 };
// After a success the figure waves and the day breaks for this many seconds
const JOY_S = 2.6;

const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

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

    // The figure moves more often than the landscape, so the last landscape is kept
    const view = document.createElement("canvas");
    const viewCtx = view.getContext("2d");
    if (!viewCtx) return;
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
    let drawnView = "";
    let drawn = "";

    function onPointerMove(e: PointerEvent) {
      const box = canvas!.getBoundingClientRect();
      mouse = [(e.clientX - box.left) / UNIT, (e.clientY - box.top) / UNIT];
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
      const w = Math.ceil(width / UNIT);
      const h = Math.ceil(height / UNIT);
      const scale = Math.min(2, devicePixelRatio || 1) * UNIT;
      // `view` is new in every run of the effect, while the canvas can already have its size
      if (view.width !== Math.round(w * scale) || view.height !== Math.round(h * scale)) {
        canvas!.width = view.width = Math.round(w * scale);
        canvas!.height = view.height = Math.round(h * scale);
        canvas!.style.width = `${w * UNIT}px`;
        canvas!.style.height = `${h * UNIT}px`;
        drawn = drawnView = "";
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
      const plateTop = Math.floor((plate?.offsetTop ?? height) / UNIT);
      const x = Math.min(w - 44, Math.floor((plate?.offsetWidth ?? width) / UNIT) - 48);
      const hop = !still && joy < 1.9 ? Math.abs(Math.sin((joy * Math.PI) / 0.62)) * 14 * Math.exp(-joy * 0.7) : 0;
      const shake = !still && wrong && pose === "sad" && now % 4 < 0.5 ? Math.round(Math.sin(now * 26) * 1.6) : 0;
      const y = plateTop - raised - hop;

      // The eyes: towards the active field, then the mouse, and by default the form
      const [lookX, lookY]: Point = field ? [-200, 40] : mouse ? [mouse[0] - x - 13, mouse[1] - y - 12] : [-60, 14];
      const distance = Math.hypot(lookX, lookY) || 1;
      const look: Point = pose === "sad" ? [-1, 3] : [clamp(lookX / distance, -1, 1) * 3, clamp(lookY / distance, -1, 1) * 2];
      eyes = [mix(eyes[0], look[0], follow), mix(eyes[1], look[1], follow)];
      const eyesNow: Point = [Math.round(eyes[0] * 20) / 20, Math.round(eyes[1] * 20) / 20];
      const closed = pose === "sleep" || pose === "cover" || (!still && now % 4.3 < 0.13);
      const hand = pose === "wave" ? (still ? 1 : 1 + (Math.floor(now * 4) % 2)) : 0;

      // Nothing is drawn while the picture stays the same
      const viewKey = [progress.toFixed(3), clouds.toFixed(4)].join();
      const key = [viewKey, x, y.toFixed(2), shake, eyesNow, closed, hand].join();
      if (key === drawn) return;
      drawn = key;
      if (viewKey !== drawnView) {
        drawnView = viewKey;
        viewCtx!.setTransform(scale, 0, 0, scale, 0, 0);
        paint(viewCtx!, landscape(progress * 2, w, h, { horizon: 0.6, unit: 1 / UNIT, sunX: 0.72, sunRadius: 12, lift: 1.25, drift: clouds * 60 }));
      }
      ctx!.setTransform(1, 0, 0, 1, 0, 0);
      ctx!.drawImage(view, 0, 0);
      ctx!.setTransform(scale, 0, 0, scale, 0, 0);
      paint(ctx!, figure(x + shake, y, 1, { eyes: eyesNow, closed, hand, sad: pose === "sad" }));
    }

    addEventListener("pointermove", onPointerMove);
    tick();
    return () => {
      cancelAnimationFrame(request);
      removeEventListener("pointermove", onPointerMove);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="absolute bottom-0 left-0 block size-full" />;
}
