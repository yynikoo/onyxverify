"use client";

import { useEffect, useRef, useState } from "react";

/** Timeline (ms): particles drift, gather into the text by 5 s, hold 1 s, scatter 1 s, fade out. */
const GATHER_START = 1200;
const FORMED_AT = 5000;
const HOLD_UNTIL = 6000;
const SCATTER_UNTIL = 7000;
const FADE_UNTIL = 7500;

const SEEN_KEY = "onyx-intro-seen";
const LINES_WIDE = ["ONYX IS FUTURE"];
const LINES_NARROW = ["ONYX", "IS", "FUTURE"];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number; // target point in the text
  ty: number;
  sx: number; // position when gathering started
  sy: number;
  ex: number; // scatter velocity
  ey: number;
  r: number;
  a: number;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Sample points of the text, laid out to fit the screen. */
function textPoints(width: number, height: number): { x: number; y: number }[] {
  const lines = width < 560 ? LINES_NARROW : LINES_WIDE;
  const off = document.createElement("canvas");
  off.width = width;
  off.height = height;
  const ctx = off.getContext("2d")!;
  const family = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  // Largest font where the widest line fits 86% of the width and all lines fit 60% of the height.
  let size = 200;
  ctx.font = `900 ${size}px ${family}`;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  size = Math.min(size * ((width * 0.86) / widest), (height * 0.6) / (lines.length * 1.05));
  ctx.font = `900 ${size}px ${family}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff";
  const lineH = size * 1.05;
  const top = height / 2 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, i) => ctx.fillText(line, width / 2, top + i * lineH));

  const data = ctx.getImageData(0, 0, width, height).data;
  const gap = Math.max(3, Math.round(size / 26));
  const points: { x: number; y: number }[] = [];
  for (let y = 0; y < height; y += gap) {
    for (let x = 0; x < width; x += gap) {
      if (data[(y * width + x) * 4 + 3] > 128) points.push({ x, y });
    }
  }
  // Keep it smooth on phones.
  const max = 2600;
  if (points.length > max) {
    for (let i = points.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [points[i], points[j]] = [points[j], points[i]];
    }
    points.length = max;
  }
  return points;
}

/**
 * Website intro: on black, theme-coloured particles drift, gather into "ONYX IS FUTURE" by 5 s,
 * hold for 1 s, scatter over 1 s, then the page appears. Plays once per session; tap to skip.
 */
export function Intro() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(false);
  const skipRef = useRef(false);

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(SEEN_KEY) === "1";
    } catch {}
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (seen || reduced) {
      setDone(true);
      return;
    }
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {}

    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.scale(dpr, dpr);

    const accent =
      getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#5b8cff";
    const cx = w / 2;
    const cy = h / 2;

    const particles: Particle[] = textPoints(w, h).map((p) => {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const angle = Math.atan2(p.y - cy, p.x - cx) + (Math.random() - 0.5) * 1.2;
      const speed = 3 + Math.random() * 9;
      return {
        x,
        y,
        vx: (Math.random() - 0.5) * 0.6,
        vy: (Math.random() - 0.5) * 0.6,
        tx: p.x,
        ty: p.y,
        sx: x,
        sy: y,
        ex: Math.cos(angle) * speed,
        ey: Math.sin(angle) * speed,
        r: 0.8 + Math.random() * 1.3,
        a: 0.55 + Math.random() * 0.45,
      };
    });

    let start = performance.now();
    let gatherCaptured = false;
    let frame = 0;

    const draw = (now: number) => {
      // Tap to skip: jump to the scatter.
      if (skipRef.current) {
        skipRef.current = false;
        start = now - HOLD_UNTIL;
      }
      const t = now - start;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = accent;
      ctx.globalCompositeOperation = "lighter";

      if (t >= GATHER_START && !gatherCaptured) {
        gatherCaptured = true;
        for (const p of particles) {
          p.sx = p.x;
          p.sy = p.y;
        }
      }

      const fade = t > SCATTER_UNTIL ? 1 - clamp01((t - SCATTER_UNTIL) / (FADE_UNTIL - SCATTER_UNTIL)) : 1;

      for (const p of particles) {
        if (t < GATHER_START) {
          // Free drift.
          p.x += p.vx;
          p.y += p.vy;
        } else if (t < FORMED_AT) {
          // Gather into the text.
          const k = easeInOut(clamp01((t - GATHER_START) / (FORMED_AT - GATHER_START)));
          const wobble = (1 - k) * 18;
          p.x = p.sx + (p.tx - p.sx) * k + Math.sin(t / 300 + p.tx) * wobble;
          p.y = p.sy + (p.ty - p.sy) * k + Math.cos(t / 340 + p.ty) * wobble;
        } else if (t < HOLD_UNTIL) {
          // Hold the text with a faint shimmer.
          p.x = p.tx + Math.sin(t / 180 + p.ty) * 0.4;
          p.y = p.ty + Math.cos(t / 210 + p.tx) * 0.4;
        } else {
          // Scatter outwards.
          const k = clamp01((t - HOLD_UNTIL) / (SCATTER_UNTIL - HOLD_UNTIL));
          p.x += p.ex * (1 + k * 2);
          p.y += p.ey * (1 + k * 2);
        }
        const scatterFade = t > HOLD_UNTIL ? 1 - clamp01((t - HOLD_UNTIL) / (SCATTER_UNTIL - HOLD_UNTIL)) * 0.7 : 1;
        ctx.globalAlpha = p.a * scatterFade * fade;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // The black backdrop fades with the particles, revealing the page.
      canvas.parentElement!.style.opacity = String(fade);

      if (t < FADE_UNTIL) frame = requestAnimationFrame(draw);
      else setDone(true);
    };
    frame = requestAnimationFrame(draw);
    // Safety net: if animation frames never run (e.g. opened in the background), never block the app.
    const safety = setTimeout(() => setDone(true), FADE_UNTIL + 1500);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(safety);
    };
  }, []);

  if (done) return null;
  return (
    <div className="intro" aria-hidden onClick={() => (skipRef.current = true)}>
      <canvas ref={canvasRef} />
    </div>
  );
}
