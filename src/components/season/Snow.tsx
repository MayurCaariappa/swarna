import { useEffect, useRef } from "react";

/** Flakes, one character per 4px pixel: a dot, a plus, a snowflake. */
const FLAKES = [["#"], [".#.", "###", ".#."], ["#.#.#", ".###.", "##.##", ".###.", "#.#.#"]];
const PX = 4;
/** Where each column of a card starts, following its stepped corner (--step-lg). */
const CORNER = [5, 3, 2, 1, 1];
const TICK_MS = 100;

/**
 * Pixel snow behind the content of its parent: `flakes` falling, and `cap`
 * pixels of snow lying along the top edge. Falling snow stops above the day
 * counter, so the counter stays easy to read. Colours come from --snow-* in
 * index.css. With "reduce motion" on, the flakes stay where they are.
 */
export default function Snow({
  flakes = 0,
  cap = 0,
  seed = 1,
  className = "",
}: {
  flakes?: number;
  cap?: number;
  seed?: number;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    const canvas = el?.querySelector("canvas");
    const g = canvas?.getContext("2d");
    if (!el || !canvas || !g) return;

    // In 4px pixels. `end`: the first row the falling snow must not reach.
    const area = { cols: 0, rows: 0, end: 0 };
    // Starts mid-fall, not with an empty sky.
    const clock: { seconds: number; timer?: ReturnType<typeof setInterval> } = { seconds: 40 };
    const random = (k: number) => {
      const v = Math.sin(k * 127.1 + seed * 311.7) * 43758.5453;
      return v - Math.floor(v);
    };

    const draw = () => {
      const { cols, rows, end } = area;
      const time = clock.seconds;
      const css = getComputedStyle(el);
      const colour = (name: string) => css.getPropertyValue(name).trim() || "#ffffff";
      g.clearRect(0, 0, cols, rows);

      const shades = [colour("--snow-1"), colour("--snow-2")];
      for (let i = 0; i < flakes; i++) {
        const kind = i % 6 === 0 ? 2 : i % 3 === 0 ? 1 : 0;
        const shape = FLAKES[kind];
        const size = shape.length;
        const speed = 3 + random(i + 50) * 3 + kind; // pixels a second
        const span = end + size;
        const y = Math.floor((random(i + 9) * span + speed * time) % span) - size;
        const x = Math.round(
          ((((i + 0.15 + random(i) * 0.7) / flakes) * cols * 7) % cols) + Math.sin(time * 0.5 + i * 2) * 1.6,
        );
        g.fillStyle = shades[kind ? 0 : i % 2];
        shape.forEach((row, dy) => {
          if (y + dy >= end) return;
          [...row].forEach((c, dx) => c === "#" && g.fillRect(x + dx, y + dy, 1, 1));
        });
      }

      if (!cap) return;
      const [lying, edge] = [colour("--snow-lying"), colour("--snow-edge")];
      for (let x = 0; x < cols; x++) {
        const top = CORNER[Math.min(x, cols - 1 - x)] ?? 0;
        const wave = 0.62 + 0.3 * Math.sin(x * 0.33 + seed) + 0.22 * Math.sin(x * 0.83 + seed * 2);
        const depth = Math.max(1, Math.round(cap * wave));
        g.fillStyle = edge;
        g.fillRect(x, top, 1, depth + 1);
        g.fillStyle = lying;
        g.fillRect(x, 0, 1, top + depth);
      }
    };

    const measure = () => {
      const cols = Math.ceil(el.offsetWidth / PX);
      const rows = Math.ceil(el.offsetHeight / PX);
      canvas.width = cols;
      canvas.height = rows;
      canvas.style.width = `${cols * PX}px`;
      canvas.style.height = `${rows * PX}px`;
      const counter = el.parentElement?.querySelector<HTMLElement>(":scope > .packbars");
      const end = counter ? Math.floor(counter.offsetTop / PX) - 1 : rows;
      Object.assign(area, { cols, rows, end });
      draw();
    };

    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const play = () => {
      clearInterval(clock.timer);
      if (!flakes || still.matches) return;
      clock.timer = setInterval(() => {
        if (document.hidden) return;
        clock.seconds += TICK_MS / 1000;
        draw();
      }, TICK_MS);
    };

    measure();
    play();
    const resized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    resized?.observe(el);
    still.addEventListener("change", play);
    dark.addEventListener("change", draw);
    return () => {
      clearInterval(clock.timer);
      resized?.disconnect();
      still.removeEventListener("change", play);
      dark.removeEventListener("change", draw);
    };
  }, [flakes, cap, seed]);

  return (
    <div ref={box} className={`snow ${className}`} aria-hidden>
      <canvas />
    </div>
  );
}
