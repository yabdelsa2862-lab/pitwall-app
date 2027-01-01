import type { Board } from "../../../shared/clock.ts";
import { SHAPES } from "./digits.ts";

/**
 * Reads the FTC scoreboard along the bottom of an event's video. FIRST's scoring software draws it, so it has
 * the same layout everywhere: four team numbers, two scores and the match clock. Only red and blue may swap
 * sides. Everything is digits in one typeface, so comparing shapes is enough; no text recognition service.
 */
export interface Pixels { data: Uint8ClampedArray | Uint8Array; width: number; height: number }

/** left, top, right, bottom and digit height, on a 1280 by 720 picture. */
type Box = readonly [number, number, number, number, number];
interface Half { patch: readonly [number, number]; teams: [Box, Box]; score?: Box }
const pair = (x0: number, x1: number, y = 616, h = 48, gap = 54): [Box, Box] => [[x0, y, x1, y + h, 18], [x0, y + gap, x1, y + gap + h, 18]];
const LAYOUTS: { light: boolean; left: Half; right: Half; clock?: Box }[] = [
  { light: false, clock: [574, 634, 707, 700, 42], // during a match
    left: { patch: [436, 700], teams: pair(334, 423), score: [427, 652, 570, 718, 37] },
    right: { patch: [846, 700], teams: pair(858, 941), score: [711, 652, 854, 718, 37] } },
  { light: false, // the same, when the clock is shown somewhere else
    left: { patch: [504, 700], teams: pair(402, 491), score: [495, 652, 637, 718, 37] },
    right: { patch: [778, 700], teams: pair(789, 873), score: [643, 652, 786, 718, 37] } },
  { light: true, // team names, before a match
    left: { patch: [20, 658], teams: pair(53, 131, 610, 45, 53) }, right: { patch: [660, 658], teams: pair(693, 771, 610, 45, 53) } },
];
export const GRID = [10, 14] as const;

export interface Glyph { shape: number[]; wide: number; left: number; height: number }

/** How inked each pixel of a box is, 0 to 1. `light` is white digits on a colour; otherwise black on white. */
function ink(p: Pixels, [x0, y0, x1, y1, tall]: Box, light: boolean) {
  const sx = p.width / 1280, sy = p.height / 720;
  const left = Math.round(x0 * sx), top = Math.round(y0 * sy), w = Math.round(x1 * sx) - left, h = Math.round(y1 * sy) - top;
  const v = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((y + top) * p.width + x + left) * 4, r = p.data[i]!, g = p.data[i + 1]!, b = p.data[i + 2]!;
    v[y * w + x] = light ? Math.min(r, g, b) : 255 - (r + g + b) / 3;
  }
  const sorted = Float32Array.from(v).sort(), paper = sorted[Math.floor(v.length * 0.3)]!, full = sorted[Math.floor(v.length * 0.985)]!;
  if (full - paper < 90) return null;
  const sharp = v.map((n) => Math.max(0, Math.min(1, (n - paper) / (full - paper))));
  if (tall * sy > 16) return { v: sharp, w, h, times: 1 };
  // Small video: blow it up smoothly first, so thin strokes stay in one piece and neighbours stay apart.
  const times = 3, big = new Float32Array(w * times * h * times);
  const at = (x: number, y: number) => sharp[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))]!;
  for (let y = 0; y < h * times; y++) for (let x = 0; x < w * times; x++) {
    const fx = (x + 0.5) / times - 0.5, fy = (y + 0.5) / times - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    big[y * w * times + x] = (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty;
  }
  return { v: big, w: w * times, h: h * times, times };
}

/** The separate marks in a picture that are about as tall as a digit, from left to right. */
export function glyphs(v: Float32Array, w: number, h: number, tall: number): Glyph[] {
  const seen = new Uint8Array(v.length), found: Glyph[] = [];
  for (let start = 0; start < v.length; start++) {
    if (seen[start] || v[start]! < 0.5) continue;
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    const stack = [start], mine = new Set<number>();
    seen[start] = 1;
    while (stack.length) {
      const at = stack.pop()!, x = at % w, y = (at - x) / w;
      mine.add(at);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, n = ny * w + nx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[n] || v[n]! < 0.5) continue;
        seen[n] = 1; stack.push(n);
      }
    }
    const height = y1 - y0 + 1, width = x1 - x0 + 1;
    if (height < tall * 0.78 || height > tall * 1.25 || width > height * 0.95) continue;
    const [gw, gh] = GRID, shape: number[] = [];
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      // Average a few points per square, blending between pixels, so small pictures work too.
      let sum = 0;
      for (const oy of [0.25, 0.75]) for (const ox of [0.25, 0.75]) {
        const fx = x0 + ((gx + ox) / gw) * width - 0.5, fy = y0 + ((gy + oy) / gh) * height - 0.5;
        const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
        const at = (x: number, y: number) => (x < x0 || x > x1 || y < y0 || y > y1 ? 0 : v[y * w + x]!);
        sum += (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty;
      }
      shape.push(sum / 4);
    }
    found.push({ shape, wide: width / height, left: x0, height });
  }
  return found.sort((a, b) => a.left - b.left);
}

/** The digit a mark looks most like, or null when it is unclear. A wrong number is worse than none. */
function digit(g: Glyph): number | null {
  const far = Array<number>(10).fill(Infinity);
  for (const s of SHAPES) {
    let sum = 0;
    for (let i = 0; i < g.shape.length; i++) sum += (g.shape[i]! - s.shape[i]!) ** 2;
    far[s.digit] = Math.min(far[s.digit]!, sum / g.shape.length + (g.wide - s.wide) ** 2);
  }
  const best = far.indexOf(Math.min(...far)), next = Math.min(...far.filter((_, i) => i !== best));
  return far[best]! < 0.09 && next - far[best]! > 0.012 ? best : null;
}

function digits(p: Pixels, box: Box, light: boolean): number[] | null {
  const area = ink(p, box, light);
  if (!area) return null;
  const out = glyphs(area.v, area.w, area.h, (box[4] * p.height * area.times) / 720).map(digit);
  return out.length && out.every((d) => d !== null) ? (out as number[]) : null;
}
const number = (d: number[] | null, most: number) => (d && d.length <= most ? Number(d.join("")) : null);

/** Which alliance a patch of the scoreboard belongs to. */
function side(p: Pixels, x: number, y: number): "red" | "blue" | null {
  let r = 0, b = 0, g = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const i = (Math.round(((y + dy) * p.height) / 720) * p.width + Math.round(((x + dx) * p.width) / 1280)) * 4;
    r += p.data[i]! / 25; g += p.data[i + 1]! / 25; b += p.data[i + 2]! / 25;
  }
  return r > 100 && r > g * 2 && r > b * 2 ? "red" : b > 90 && b > r * 2 && b > g * 1.25 ? "blue" : null;
}

export function readBoard(p: Pixels): Board | null {
  for (const { light, left, right, clock } of LAYOUTS) {
    const l = side(p, ...left.patch), r = side(p, ...right.patch);
    if (!l || !r || l === r) continue;
    const [a, b] = [left, right].map((h) => h.teams.map((box) => number(digits(p, box, light), 5))) as [(number | null)[], (number | null)[]];
    if ([...a, ...b].some((n) => n === null)) continue;
    const board: Board = l === "red" ? { red: a as number[], blue: b as number[] } : { red: b as number[], blue: a as number[] };
    const time = clock && digits(p, clock, false);
    if (time?.length === 3 && time[0]! <= 2 && time[1]! <= 5) board.clock = time[0]! * 60 + time[1]! * 10 + time[2]!;
    const [x, y] = [left, right].map((h) => (h.score ? number(digits(p, h.score, true), 3) : null)) as [number | null, number | null];
    if (x !== null && y !== null) board.score = l === "red" ? { red: x, blue: y } : { red: y, blue: x };
    return board;
  }
  return null;
}
