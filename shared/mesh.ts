/**
 * A robot model small enough to sync like a photo. Generated models have hundreds of thousands of
 * triangles and big textures; on a phone-sized field a few thousand coloured points look the same.
 *
 * Bytes: "PWM1", points (u16), triangles (u16), then per point x y z (u16 each) and r g b (u8 each),
 * then three u16 per triangle. Coordinates run 0..65535 over the longest side.
 */
export interface Mesh { positions: Float32Array; colors: Uint8Array; index: Uint16Array }
export const MESH_PREFIX = "data:application/x-pitwall-mesh;base64,";
const MAGIC = [80, 87, 77, 49];
export const MAX_POINTS = 6500;
export const MAX_TRIANGLES = 13_000;

/** Merges nearby points until the model fits. Point colours are 0..255. */
export function reduce(positions: ArrayLike<number>, colors: ArrayLike<number>, index: ArrayLike<number>): Mesh {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) { const a = i % 3; lo[a] = Math.min(lo[a]!, positions[i]!); hi[a] = Math.max(hi[a]!, positions[i]!); }
  const size = Math.max(...hi.map((h, a) => h - lo[a]!));
  if (!(size > 0) || !Number.isFinite(size)) throw new Error("That model is empty.");
  for (let cells = 96; cells >= 8; cells = Math.floor(cells * 0.88)) {
    const ids = new Map<number, number>();
    const sums: number[] = [];
    const map = new Uint32Array(positions.length / 3);
    for (let p = 0; p < map.length; p++) {
      const at = [0, 1, 2].map((a) => (positions[p * 3 + a]! - lo[a]!) / size);
      const key = at.reduce((k, v) => k * 128 + Math.min(cells - 1, Math.floor(v * cells)), 0);
      let id = ids.get(key);
      if (id === undefined) { ids.set(key, (id = ids.size)); sums.push(0, 0, 0, 0, 0, 0, 0); }
      map[p] = id;
      for (let a = 0; a < 3; a++) { sums[id * 7 + a]! += at[a]!; sums[id * 7 + 3 + a]! += colors[p * 3 + a]!; }
      sums[id * 7 + 6]!++;
    }
    if (ids.size > MAX_POINTS) continue;
    const seen = new Set<string>(), out: number[] = [];
    for (let i = 0; i + 2 < index.length; i += 3) {
      const [a, b, c] = [map[index[i]!]!, map[index[i + 1]!]!, map[index[i + 2]!]!];
      if (a === b || b === c || a === c) continue;
      const key = [a, b, c].sort((x, y) => x - y).join();
      if (!seen.has(key)) { seen.add(key); out.push(a, b, c); }
    }
    if (out.length > MAX_TRIANGLES * 3) continue;
    if (!out.length) break;
    const n = ids.size, mesh = { positions: new Float32Array(n * 3), colors: new Uint8Array(n * 3), index: new Uint16Array(out) };
    for (let p = 0; p < n; p++) for (let a = 0; a < 3; a++) {
      mesh.positions[p * 3 + a] = sums[p * 7 + a]! / sums[p * 7 + 6]!;
      mesh.colors[p * 3 + a] = Math.round(sums[p * 7 + 3 + a]! / sums[p * 7 + 6]!);
    }
    return mesh;
  }
  throw new Error("That model could not be made small enough.");
}

export function encodeMesh(m: Mesh): string {
  const points = m.positions.length / 3, triangles = m.index.length / 3;
  const view = new DataView(new ArrayBuffer(8 + points * 9 + triangles * 6));
  MAGIC.forEach((b, i) => view.setUint8(i, b));
  view.setUint16(4, points, true);
  view.setUint16(6, triangles, true);
  let at = 8;
  for (const v of m.positions) { view.setUint16(at, Math.round(Math.max(0, Math.min(1, v)) * 65535), true); at += 2; }
  for (const v of m.colors) view.setUint8(at++, v);
  for (const v of m.index) { view.setUint16(at, v, true); at += 2; }
  let text = "";
  for (const b of new Uint8Array(view.buffer)) text += String.fromCharCode(b);
  return MESH_PREFIX + btoa(text);
}

/** Null when the text is not a sound model, so a damaged record cannot break a page. */
export function decodeMesh(text: unknown): Mesh | null {
  if (typeof text !== "string" || !text.startsWith(MESH_PREFIX)) return null;
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(text.slice(MESH_PREFIX.length)), (c) => c.charCodeAt(0)); } catch { return null; }
  if (bytes.length < 8 || MAGIC.some((b, i) => bytes[i] !== b)) return null;
  const view = new DataView(bytes.buffer), points = view.getUint16(4, true), triangles = view.getUint16(6, true);
  if (!points || !triangles || bytes.length !== 8 + points * 9 + triangles * 6) return null;
  const positions = new Float32Array(points * 3), index = new Uint16Array(triangles * 3);
  for (let i = 0; i < positions.length; i++) positions[i] = view.getUint16(8 + i * 2, true) / 65535;
  const colors = bytes.slice(8 + points * 6, 8 + points * 9);
  for (let i = 0; i < index.length; i++) { index[i] = view.getUint16(8 + points * 9 + i * 2, true); if (index[i]! >= points) return null; }
  return { positions, colors, index };
}

/** Quarter turns, for models that arrive lying down or facing sideways. */
export function turnMesh(m: Mesh, axis: "up" | "side"): Mesh {
  const p = new Float32Array(m.positions.length);
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!];
    p.set(axis === "up" ? [z, y, 1 - x] : [x, 1 - z, y], i);
  }
  const lo = [0, 1, 2].map((a) => { let v = Infinity; for (let i = a; i < p.length; i += 3) v = Math.min(v, p[i]!); return v; });
  for (let i = 0; i < p.length; i++) p[i] = p[i]! - lo[i % 3]!;
  return { ...m, positions: p };
}
