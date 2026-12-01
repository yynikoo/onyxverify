"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Timeline (ms): particles drift all over the screen, gather into the text by 5 s, hold it 3 s,
 * scatter outward over 1 s, then the black backdrop fades and the page appears.
 */
const GATHER_START = 1200;
const FORMED_AT = 5000;
const HOLD_UNTIL = 8000;
const SCATTER_UNTIL = 9000;
const FADE_UNTIL = 9500;

const SEEN_KEY = "onyx-intro-seen";
const LINES_WIDE = ["ONYX IS FUTURE"];
const LINES_NARROW = ["ONYX", "IS", "FUTURE"];

interface Particle {
  x: number;
  y: number;
  vx: number; // drift velocity (px per ms)
  vy: number;
  tx: number; // loose target in the text
  ty: number;
  sx: number; // position when gathering started
  sy: number;
  dx: number; // scatter direction (unit)
  dy: number;
  dist: number; // how far it flies when scattering
  phase: number;
  size: number;
  a: number;
}

interface Dust {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  a: number;
  phase: number;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** Sample points of the text, laid out to fit the screen. */
function textPoints(width: number, height: number, max: number): { points: { x: number; y: number }[]; size: number } {
  const lines = width < 560 ? LINES_NARROW : LINES_WIDE;
  const off = document.createElement("canvas");
  off.width = width;
  off.height = height;
  const ctx = off.getContext("2d")!;
  const family = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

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
  const gap = Math.max(3, Math.round(size / 24));
  const points: { x: number; y: number }[] = [];
  for (let y = 0; y < height; y += gap) {
    for (let x = 0; x < width; x += gap) {
      if (data[(y * width + x) * 4 + 3] > 128) points.push({ x, y });
    }
  }
  for (let i = points.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [points[i], points[j]] = [points[j], points[i]];
  }
  if (points.length > max) points.length = max;
  return { points, size };
}

/**
 * Website intro: on black, theme-coloured particles drift all over the screen, gather loosely into
 * "ONYX IS FUTURE" by 5 s, hold 3 s, scatter outward, then the page appears.
 * Plays once per session; tap to skip.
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
    const box = canvas.parentElement!; // the fixed, full-screen .intro element
    const ctx = canvas.getContext("2d")!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const accent =
      getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#5b8cff";

    // Screen-dependent layout. Recomputed whenever the viewport changes: in Telegram the app
    // expands / goes full screen right after opening, so the first size is not the final one.
    let w = 0;
    let h = 0;
    let loose = 2;
    const phone = (box.clientWidth || window.innerWidth) < 560;
    const particles: Particle[] = [];
    const dust: Dust[] = [];

    /** Point every particle at the text laid out for the current size. */
    const retarget = () => {
      const { points, size: fontSize } = textPoints(w, h, phone ? 2000 : 2600);
      loose = Math.max(1.5, fontSize / 30); // how far each particle sits from its exact spot
      const cx = w / 2;
      const cy = h / 2;
      const diag = Math.hypot(w, h);
      if (particles.length === 0) {
        for (let i = 0; i < points.length; i++) {
          const x = rand(-40, w + 40);
          const y = rand(-40, h + 40);
          particles.push({
            x, y, vx: rand(-0.03, 0.03), vy: rand(-0.03, 0.03), tx: 0, ty: 0, sx: x, sy: y, dx: 0, dy: 0, dist: 0,
            phase: Math.random() * Math.PI * 2, size: rand(1.2, 2.6), a: rand(0.5, 1),
          });
        }
      }
      particles.forEach((p, i) => {
        const pt = points.length ? points[i % points.length] : { x: cx, y: cy };
        p.tx = pt.x + rand(-loose, loose);
        p.ty = pt.y + rand(-loose, loose);
        const angle = Math.atan2(p.ty - cy, p.tx - cx) + rand(-1.3, 1.3); // mostly outward, loosely
        p.dx = Math.cos(angle);
        p.dy = Math.sin(angle);
        p.dist = Math.pow(Math.random(), 1.6) * 0.45 * diag + 20; // many short hops, a few long flights
      });
    };

    const resize = () => {
      const nw = Math.max(1, Math.round(box.clientWidth || window.innerWidth));
      const nh = Math.max(1, Math.round(box.clientHeight || window.innerHeight));
      if (nw === w && nh === h) return;
      const sx = w ? nw / w : 1;
      const sy = h ? nh / h : 1;
      w = nw;
      h = nh;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Stretch what's already on screen to the new size, then re-centre the text.
      for (const d of dust) {
        d.x *= sx;
        d.y *= sy;
      }
      for (const p of particles) {
        p.x *= sx;
        p.y *= sy;
        p.sx *= sx;
        p.sy *= sy;
      }
      if (dust.length === 0) {
        for (let i = 0; i < (phone ? 160 : 260); i++) {
          dust.push({
            x: Math.random() * w, y: Math.random() * h, vx: rand(-0.025, 0.025), vy: rand(-0.025, 0.025),
            size: rand(0.8, 2), a: rand(0.15, 0.55), phase: Math.random() * Math.PI * 2,
          });
        }
      }
      retarget();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(box);
    window.addEventListener("resize", resize);
    window.Telegram?.WebApp?.onEvent?.("viewportChanged", resize);
    window.Telegram?.WebApp?.onEvent?.("fullscreenChanged", resize);

    let start = performance.now();
    let last = start;
    let gatherCaptured = false;
    let frame = 0;

    const draw = (now: number) => {
      if (skipRef.current) {
        skipRef.current = false;
        start = now - HOLD_UNTIL; // tap: jump straight to the scatter
      }
      resize(); // cheap no-op unless the viewport changed (covers clients that don't fire resize events)
      const t = now - start;
      const dt = Math.min(48, now - last); // ms since last frame (capped after a stall)
      last = now;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = accent;

      const fade = t > SCATTER_UNTIL ? 1 - clamp01((t - SCATTER_UNTIL) / (FADE_UNTIL - SCATTER_UNTIL)) : 1;

      // Dust everywhere, wrapping around the edges.
      for (const d of dust) {
        d.x = (d.x + d.vx * dt + w) % w;
        d.y = (d.y + d.vy * dt + h) % h;
        ctx.globalAlpha = d.a * (0.7 + 0.3 * Math.sin(t / 700 + d.phase)) * fade;
        ctx.fillRect(d.x, d.y, d.size, d.size);
      }

      if (t >= GATHER_START && !gatherCaptured) {
        gatherCaptured = true;
        for (const p of particles) {
          p.sx = p.x;
          p.sy = p.y;
        }
      }

      for (const p of particles) {
        let alpha = p.a;
        if (t < GATHER_START) {
          // Free drift.
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        } else if (t < FORMED_AT) {
          // Gather into the text along a wavy path.
          const k = easeInOut(clamp01((t - GATHER_START) / (FORMED_AT - GATHER_START)));
          const wobble = (1 - k) * 26;
          p.x = p.sx + (p.tx - p.sx) * k + Math.sin(t / 320 + p.phase) * wobble;
          p.y = p.sy + (p.ty - p.sy) * k + Math.cos(t / 360 + p.phase) * wobble;
        } else if (t < HOLD_UNTIL) {
          // Hold the (loose) text: each particle keeps wandering a little around its spot.
          p.x = p.tx + Math.sin(t / 520 + p.phase) * loose * 0.8;
          p.y = p.ty + Math.cos(t / 610 + p.phase * 1.3) * loose * 0.8;
        } else {
          // Scatter: fly far outward over the full second (time-based, so slow phones still see it).
          const k = clamp01((t - HOLD_UNTIL) / (SCATTER_UNTIL - HOLD_UNTIL));
          const e = k * (2 - k); // gentle ease-out: visible spreading for the whole second
          const holdX = p.tx + Math.sin(HOLD_UNTIL / 520 + p.phase) * loose * 0.8;
          const holdY = p.ty + Math.cos(HOLD_UNTIL / 610 + p.phase * 1.3) * loose * 0.8;
          p.x = holdX + p.dx * p.dist * e;
          p.y = holdY + p.dy * p.dist * e;
          alpha *= 1 - clamp01((k - 0.6) / 0.4); // stay bright while flying, fade at the end
        }
        ctx.globalAlpha = alpha * fade;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }

      // The black backdrop fades last, revealing the page.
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
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.Telegram?.WebApp?.offEvent?.("viewportChanged", resize);
      window.Telegram?.WebApp?.offEvent?.("fullscreenChanged", resize);
    };
  }, []);

  if (done) return null;
  return (
    <div className="intro" aria-hidden onClick={() => (skipRef.current = true)}>
      <canvas ref={canvasRef} />
    </div>
  );
}
