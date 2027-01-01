import { Mesh as ThreeMesh, type BufferGeometry, type MeshStandardMaterial, type Texture } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { reduce, type Mesh } from "../../../shared/mesh.ts";

function pixels(map: Texture | null) {
  const image = map?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!image?.width) return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(1024, image.width);
  canvas.height = Math.min(1024, image.height);
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(image, 0, 0, canvas.width, canvas.height);
  return g.getImageData(0, 0, canvas.width, canvas.height);
}

/** Reads a .glb from any generator and shrinks it to something that syncs like a photo. */
export async function importModel(file: File): Promise<Mesh> {
  if (file.size > 80_000_000) throw new Error("That file is over 80 MB. Export a smaller one.");
  let scene;
  try { ({ scene } = await new GLTFLoader().parseAsync(await file.arrayBuffer(), "")); }
  catch { throw new Error("That is not a model Pitwall can read. Use a plain .glb file, without Draco or Meshopt compression."); }
  scene.updateMatrixWorld(true);
  const positions: number[] = [], colors: number[] = [], index: number[] = [];
  scene.traverse((o) => {
    if (!(o instanceof ThreeMesh)) return;
    const g = (o.geometry as BufferGeometry).clone().applyMatrix4(o.matrixWorld);
    const material = (Array.isArray(o.material) ? o.material[0] : o.material) as MeshStandardMaterial;
    const image = pixels(material.map ?? null), base = positions.length / 3;
    const pos = g.getAttribute("position"), uv = g.getAttribute("uv"), paint = g.getAttribute("color");
    const srgb = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
    const tint = [material.color?.r ?? 1, material.color?.g ?? 1, material.color?.b ?? 1];
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      const own = paint ? [paint.getX(i), paint.getY(i), paint.getZ(i)] : [1, 1, 1];
      let rgb = own.map((v, a) => srgb(v * tint[a]!));
      if (image && uv) {
        const wrap = (v: number, n: number) => Math.min(n - 1, Math.floor((v - Math.floor(v)) * n));
        const at = (wrap(uv.getY(i), image.height) * image.width + wrap(uv.getX(i), image.width)) * 4;
        rgb = rgb.map((v, a) => (v * image.data[at + a]!) / 255);
      }
      colors.push(...rgb);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(base + g.index.getX(i));
    else for (let i = 0; i < pos.count; i++) index.push(base + i);
  });
  return reduce(positions, colors, index);
}
