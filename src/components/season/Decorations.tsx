import type { ReactNode } from "react";
import { FestiveContext, useFestive } from "./festive";
import Snow from "./Snow";

/** A home screen's column of cards, dressed up when `festive`. */
export function HomeStack({ festive, children }: { festive: boolean; children: ReactNode }) {
  return (
    <FestiveContext value={festive}>
      <div className={`stack${festive ? " festive" : ""}`}>
        {festive && <Snow flakes={44} seed={2} className="snow-page" />}
        {children}
      </div>
    </FestiveContext>
  );
}

/** Snow falling inside the lilac card, and lying along its top. */
export function HeroSnow() {
  return useFestive() ? <Snow flakes={16} cap={4} seed={3} /> : null;
}

/** Snow lying along the top of a small tile. */
export function TileSnow({ seed }: { seed: number }) {
  return useFestive() ? <Snow cap={3} seed={seed} /> : null;
}

const COLOURS: Record<string, string> = {
  G: "#2f7a5b",
  W: "#ffffff",
  L: "#eeebfb", // white with a touch of lilac, so it shows on the white page
  R: "#d9577a",
  Y: "#f0b53a",
  V: "#8b6bd1",
  T: "#b9733f",
};
const TREE = [
  "......Y......",
  ".....YYY.....",
  "......Y......",
  ".....WGG.....",
  "....WWGGG....",
  "...GGRGGGG...",
  ".....GGG.....",
  "....WWGGG....",
  "...WWGGYGG...",
  "..GGVGGGGGG..",
  "....GGGGG....",
  "...WWGGGRG...",
  "..WWGGGGGGG..",
  ".GGYGGGVGGGG.",
  "GGGGGGGGGGGGG",
  ".....TTT.....",
  ".....TTT.....",
];
const HAT = [
  ".....RRRR...",
  "...RRRRRRR..",
  "..RRRRRRRRR.",
  "..RRRRRRR.LL",
  ".RRRRRRRR.LL",
  ".RRRRRRRR...",
  "LLLLLLLLLL..",
  "LLLLLLLLLL..",
];

function Picture({ rows, px, className }: { rows: string[]; px: number; className: string }) {
  const [w, h] = [rows[0].length, rows.length];
  return (
    <svg
      aria-hidden
      className={className}
      width={w * px}
      height={h * px}
      viewBox={`0 0 ${w} ${h}`}
      shapeRendering="crispEdges"
    >
      {Object.entries(COLOURS).map(([letter, fill]) => {
        const d = rows
          .flatMap((row, y) =>
            [...row.matchAll(new RegExp(`${letter}+`, "g"))].map(
              (m) => `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`,
            ),
          )
          .join("");
        return d && <path key={letter} fill={fill} d={d} />;
      })}
    </svg>
  );
}

/** Stands on the day counter, in whatever room the big number leaves (none = hidden). */
export function Tree() {
  return useFestive() ? (
    <span className="tree-spot">
      <Picture rows={TREE} px={4} className="tree" />
    </span>
  ) : null;
}

export function SantaHat() {
  return useFestive() ? <Picture rows={HAT} px={3} className="santa-hat" /> : null;
}
