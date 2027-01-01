import {
  ACESFilmicToneMapping, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, DirectionalLight, DoubleSide, EdgesGeometry,
  ExtrudeGeometry, Group, HemisphereLight, Mesh, MeshStandardMaterial, Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, Shape,
  SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Mesh as RobotMesh } from "../../../shared/mesh.ts";

// Inches. x runs right and z towards the audience, from the middle of the field; red is on the left.
// Sizes and places come from section 9 of the BIOBUZZ manual (TU15). The field looks the same turned half way round.
const RED = 0xd92d30, BLUE = 0x1f62e0, HALF = 72;
const RED_PATH = 0xff5a5e, BLUE_PATH = 0x5b8cff;
const ALUMINIUM = 0xc3c8cd, DARK = 0x1d2023, POLLEN = 0xffc400, GREEN = 0x2f9e55;
interface Finish { opacity?: number; metal?: boolean; rough?: number }
const solid = (color: number, { opacity = 1, metal = false, rough = metal ? 0.38 : 0.62 }: Finish = {}) => new MeshStandardMaterial({
  color, roughness: rough, metalness: metal ? 0.85 : 0, ...(opacity < 1 ? { transparent: true, opacity, depthWrite: false, side: DoubleSide } : {}),
});
/** See-through parts would throw a shadow as black as solid ones. */
function part(geometry: BufferGeometry, color: number, finish: Finish = {}) {
  const m = new Mesh(geometry, solid(color, finish));
  m.castShadow = (finish.opacity ?? 1) === 1;
  m.receiveShadow = true;
  return m;
}
function box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, finish: Finish = {}) {
  const small = Math.min(w, h, d);
  const m = part(small < 0.5 ? new BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, Math.min(0.5, small * 0.22)), color, finish);
  m.position.set(x, y, z);
  return m;
}
const ball = (r: number, color: number, x: number, y: number, z: number) => {
  const m = part(new SphereGeometry(r, 20, 14), color, { rough: 0.45 });
  m.position.set(x, y, z);
  return m;
};
/** A round bar between two points. */
function bar(a: Vector3, b: Vector3, color: number, thick = 1, finish: Finish = {}) {
  const m = part(new CylinderGeometry(thick / 2, thick / 2, a.distanceTo(b), 10).rotateX(Math.PI / 2), color, finish);
  m.position.copy(a).lerp(b, 0.5);
  m.lookAt(b);
  return m;
}
/** A disc or roller lying along x. */
function roll(r: number, length: number, color: number, x: number, y: number, z: number, finish: Finish = {}) {
  const m = part(new CylinderGeometry(r, r, length, 28).rotateZ(Math.PI / 2), color, finish);
  m.position.set(x, y, z);
  return m;
}
function ringAt(y: number, r: number, thick: number, color: number) {
  const m = part(new TorusGeometry(r, thick, 10, 28).rotateX(Math.PI / 2), color, { rough: 0.5 });
  m.position.y = y;
  return m;
}

/** Joins all solid parts that look the same, so a phone draws a handful of shapes instead of hundreds. */
function fuse(g: Group): Group {
  const kinds = new Map<string, { material: MeshStandardMaterial; shapes: BufferGeometry[] }>(), joined: Mesh[] = [];
  g.updateMatrixWorld(true);
  g.traverse((o) => {
    if (!(o instanceof Mesh) || !o.castShadow || !(o.material instanceof MeshStandardMaterial) || o.material.vertexColors) return;
    const m = o.material, key = [m.color.getHex(), m.roughness, m.metalness, m.side].join();
    const shape = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    shape.deleteAttribute("uv");
    (kinds.get(key) ?? kinds.set(key, { material: m.clone(), shapes: [] }).get(key)!).shapes.push(shape);
    joined.push(o);
  });
  for (const o of joined) { o.removeFromParent(); o.geometry.dispose(); (o.material as MeshStandardMaterial).dispose(); }
  for (const { material, shapes } of kinds.values()) {
    const whole = new Mesh(mergeGeometries(shapes), material);
    whole.castShadow = whole.receiveShadow = true;
    g.add(whole);
    for (const shape of shapes) shape.dispose();
  }
  return g;
}

/** One alliance's half, drawn for red. Blue is the same thing turned round. */
function allianceHalf(color: number): Group {
  const g = new Group();
  // Tape on the tiles, and around the drive team's area outside the wall.
  const tape = (w: number, d: number, x: number, z: number, y = 0.12) => g.add(box(w, 0.1, d, color, x, y, z, { rough: 0.8 }));
  tape(11, 1.2, -66.5, -47); tape(11, 1.2, -66.5, -25); tape(1.2, 23, -61.4, -36); tape(23, 1.6, -60.5, 71);
  tape(50, 1.6, -101, -48, -1.9); tape(50, 1.6, -101, 48, -1.9); tape(1.6, 97.6, -126, 0, -1.9);
  for (let i = 0; i < 4; i++) g.add(ball(1.4, POLLEN, -70 + i * 2.9, 1.5, 70.5));
  for (const [x, z] of [[-69.5, 24], [-24, -69.5]] as const) {
    const flower = new Group();
    for (const [dx, dz] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]] as const) flower.add(bar(new Vector3(dx, 0.4, dz), new Vector3(dx, 21.3, dz), GREEN, 0.6));
    flower.add(part(new CylinderGeometry(2.9, 3.1, 0.6, 28), DARK).translateY(0.3), ringAt(4, 2.6, 0.4, POLLEN), ringAt(21.3, 2.7, 0.55, POLLEN));
    for (let i = 0; i < 3; i++) flower.add(ball(1.4, POLLEN, 0, 2 + i * 2.8, 0));
    flower.position.set(x, 0, z);
    g.add(flower);
  }
  // The hive: two cells on an arm that rests 30 degrees either way.
  const hive = new Group();
  const shape = new Shape([[-10, 0], [10, 0], [10, 10], [0, 15], [-10, 10]].map(([x, y]) => new Vector2(x, y)));
  for (const end of [1, -1]) {
    const geometry = new ExtrudeGeometry(shape, { depth: 12, bevelEnabled: false });
    const cell = new Group(), edges = new EdgesGeometry(geometry), at = edges.getAttribute("position");
    cell.add(part(geometry, color, { opacity: 0.28, rough: 0.2 }));
    for (let i = 0; i < at.count; i += 2) cell.add(bar(new Vector3().fromBufferAttribute(at, i), new Vector3().fromBufferAttribute(at, i + 1), color, 0.8));
    edges.dispose();
    cell.position.set(0, -2, end > 0 ? 9.4 : -21.4);
    hive.add(cell);
  }
  hive.add(box(1.5, 1.5, 20, ALUMINIUM, 0, 0, 0, { metal: true }));
  hive.position.set(-12.75, 43.95, 0);
  hive.rotation.x = -Math.PI / 6;
  for (let i = -1; i <= 1; i++) hive.add(ball(1.8, color, i * 4, 0.5, 13));
  g.add(hive);
  for (const z of [-19.5, 19.5]) g.add(bar(new Vector3(-24.7, 0.6, z), new Vector3(-18, 43.95, 0), ALUMINIUM, 1.3, { metal: true }));
  g.add(box(2, 1.2, 41, DARK, -24.7, 0.6, 0));
  return g;
}

/** Foam tiles: grey squares that lock together with teeth, a little uneven like the real ones. */
function tiles(): CanvasTexture {
  const size = 1536, tile = size / 6, canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const c = canvas.getContext("2d")!;
  for (let x = 0; x < 6; x++) for (let y = 0; y < 6; y++) {
    const shade = 70 + ((x * 7 + y * 13) % 5) * 2;
    c.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
    c.fillRect(x * tile, y * tile, tile, tile);
  }
  c.strokeStyle = "#2f3338"; c.lineWidth = 2.5; c.lineJoin = "round";
  const teeth = 12, step = size / (6 * teeth), deep = 7;
  for (let i = 1; i < 6; i++) for (const upright of [true, false]) {
    c.beginPath();
    for (let k = 0; k <= 6 * teeth; k++) {
      const off = i * tile + (k % 2 ? deep : -deep);
      for (const along of [k * step, (k + 1) * step]) { if (upright) c.lineTo(off, along); else c.lineTo(along, off); }
    }
    c.stroke();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

function field(): Group {
  const g = new Group();
  const floor = new Mesh(new PlaneGeometry(144, 144), new MeshStandardMaterial({ map: tiles(), roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const ground = new Mesh(new PlaneGeometry(700, 700), new ShadowMaterial({ opacity: 0.35 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -2;
  ground.receiveShadow = true;
  g.add(floor, ground, box(146, 1.8, 146, DARK, 0, -1, 0));
  // Clear walls in a metal frame.
  const metal = { metal: true };
  for (const s of [-1, 1]) {
    g.add(box(144, 11, 0.3, 0xdfe8ee, 0, 6, s * 72.5, { opacity: 0.16, rough: 0.1 }), box(0.3, 11, 144, 0xdfe8ee, s * 72.5, 6, 0, { opacity: 0.16, rough: 0.1 }));
    for (const y of [0.6, 12]) g.add(box(147, 1.1, 1.2, ALUMINIUM, 0, y, s * 72.7, metal), box(1.2, 1.1, 147, ALUMINIUM, s * 72.7, y, 0, metal));
    for (let i = -3; i <= 3; i += 2) g.add(box(1, 11, 1, ALUMINIUM, i * 24.2, 6, s * 72.7, metal), box(1, 11, 1, ALUMINIUM, s * 72.7, 6, i * 24.2, metal));
  }
  g.add(bar(new Vector3(-18, 43.95, 0), new Vector3(18, 43.95, 0), ALUMINIUM, 1.4, metal));
  const blue = allianceHalf(BLUE);
  blue.rotation.y = Math.PI;
  g.add(allianceHalf(RED), blue);
  return fuse(g);
}

function label(text: string, color: number): Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 88;
  const c = canvas.getContext("2d")!;
  c.fillStyle = `#${color.toString(16).padStart(6, "0")}`;
  c.beginPath(); c.roundRect(22, 4, 212, 80, 40); c.fill();
  c.fillStyle = "#fff"; c.font = "600 58px 'Barlow Condensed', sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText(text, 128, 47);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map, depthTest: false, toneMapped: false }));
  s.scale.set(20, 6.9, 1);
  s.renderOrder = 5;
  return s;
}

export interface RobotLook { drivetrain?: string; launches?: boolean; mesh?: RobotMesh | null }

/** Their own model when there is one, otherwise an 18-inch stand-in built from the pit answers. Front is -z. */
export function robot(look: RobotLook, color: number): Group {
  const g = new Group();
  if (look.mesh) {
    const { positions, colors, index } = look.mesh;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    const paint = new Float32Array(colors.length), c = new Color();
    for (let i = 0; i < colors.length; i += 3) { c.setRGB(colors[i]! / 255, colors[i + 1]! / 255, colors[i + 2]! / 255, SRGBColorSpace); paint.set([c.r, c.g, c.b], i); }
    geometry.setAttribute("color", new BufferAttribute(paint, 3));
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    const size = geometry.boundingBox!.getSize(new Vector3()), middle = geometry.boundingBox!.getCenter(new Vector3());
    // Generated models have no scale. An FTC robot starts inside an 18-inch cube.
    const scale = 18 / Math.max(size.x, size.y, size.z);
    const m = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: DoubleSide }));
    m.scale.setScalar(scale);
    m.position.set(-middle.x * scale, -geometry.boundingBox!.min.y * scale + 0.3, -middle.z * scale);
    m.castShadow = m.receiveShadow = true;
    g.add(m, box(17, 0.3, 17, color, 0, 0.2, 0));
    return g;
  }
  const tank = look.drivetrain === "Tank", mecanum = look.drivetrain === "Mecanum", metal = { metal: true };
  // The frame: two channels, joined front and back, with a plate on top.
  for (const x of [-5.6, 5.6]) g.add(box(1.9, 1.9, 17, ALUMINIUM, x, 2.9, 0, metal));
  g.add(box(11, 1.9, 1.9, ALUMINIUM, 0, 2.9, 7.4, metal), box(11, 1.9, 1.9, ALUMINIUM, 0, 2.9, -3.6, metal), box(12.6, 0.4, 13, DARK, 0, 4.2, 1.8));
  for (const x of [-7.7, 7.7]) {
    for (const z of tank ? [-6, 0, 6] : [-6, 6]) {
      g.add(roll(mecanum ? 1.55 : 2, 1.7, mecanum ? 0x3a3f45 : DARK, x, 2, z, { rough: 0.9 }), roll(0.9, 1.9, ALUMINIUM, x, 2, z, metal));
      // Mecanum wheels carry small rollers set at 45 degrees, mirrored from corner to corner.
      if (mecanum) for (let i = 0; i < 9; i++) {
        const roller = new Group(), one = part(new CylinderGeometry(0.42, 0.42, 1.9, 8), 0x16181a, { rough: 0.9 });
        one.rotation.z = Math.PI / 2; one.rotation.y = (x * z > 0 ? 1 : -1) * Math.PI / 4;
        one.position.y = 1.55;
        roller.add(one);
        roller.rotation.x = (i / 9) * Math.PI * 2;
        roller.position.set(x, 2, z);
        g.add(roller);
      }
    }
    if (tank) g.add(box(1, 0.5, 13, DARK, x, 4, 0));
    // The alliance markers are the side plates, so the colour reads from far away.
    g.add(box(0.45, 5.4, 13.5, color, x * 0.86, 7.3, 0.6, { rough: 0.4 }));
  }
  // Rubber wheels across the front pick balls up.
  g.add(bar(new Vector3(-6, 3.4, -8.3), new Vector3(6, 3.4, -8.3), ALUMINIUM, 0.5, metal));
  for (let i = -2; i <= 2; i++) g.add(roll(1.6, 1, GREEN, i * 2.4, 3.4, -8.3, { rough: 0.8 }));
  g.add(box(5.6, 1.4, 4.2, 0x2a2e33, -2.2, 5.2, 5.2), box(5, 0.15, 1, 0xff7a1a, -2.2, 5.95, 5.2), box(2.6, 2.6, 5.4, 0x111315, 3.6, 5.8, 4.6));
  if (look.launches) {
    // A flywheel under a curved hood.
    for (const x of [-3.4, 3.4]) g.add(box(0.4, 8.6, 6.4, ALUMINIUM, x, 8.6, -0.6, metal));
    g.add(roll(2.2, 1.4, DARK, -1.2, 10, -0.6, { rough: 0.9 }), roll(2.2, 1.4, DARK, 1.2, 10, -0.6, { rough: 0.9 }), roll(0.35, 7.6, ALUMINIUM, 0, 10, -0.6, metal));
    const hood = part(new CylinderGeometry(4, 4, 6.4, 24, 1, true, Math.PI * 0.05, Math.PI * 0.55).rotateZ(Math.PI / 2), color, { rough: 0.35 });
    (hood.material as MeshStandardMaterial).side = DoubleSide;
    hood.position.set(0, 10, -0.6);
    g.add(hood);
  } else {
    // A two-stage lift with a claw.
    for (const x of [-2.6, 2.6]) g.add(box(0.9, 13, 0.9, ALUMINIUM, x, 10.6, 1.2, metal), box(0.7, 6, 0.7, 0x8c9298, x, 14.6, 0.4, metal));
    g.add(box(6.2, 0.9, 0.9, ALUMINIUM, 0, 17, 1.2, metal), box(4.4, 1, 1.6, color, 0, 12.4, -0.6, { rough: 0.4 }));
    for (const x of [-1.5, 1.5]) g.add(box(0.5, 0.9, 4, DARK, x, 12.4, -3));
  }
  return fuse(g);
}

export interface FieldRobot extends RobotLook { team: number; color: "red" | "blue"; /** The drawn auto path, as red, in the pit form's 0..1000 square. */ path?: number[][] }

/** Drawing without a graphics chip, as some school laptops do, is many times slower. They get no shadows or reflections. */
function weak(renderer: WebGLRenderer): boolean {
  const gl = renderer.getContext(), info = gl.getExtension("WEBGL_debug_renderer_info");
  return /swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
}
/** Gym lighting: soft reflections all round and one lamp that casts shadows over `reach` inches. */
function lights(renderer: WebGLRenderer, scene: Scene, reach: number): () => void {
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  if (weak(renderer)) {
    const lamp = new DirectionalLight(0xffffff, 3);
    lamp.position.set(0.35, 1, 0.45);
    scene.add(new HemisphereLight(0xffffff, 0x8a8f95, 2.4), lamp);
    return () => {};
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const maker = new PMREMGenerator(renderer), room = new RoomEnvironment(), light = maker.fromScene(room, 0.04);
  room.dispose(); maker.dispose();
  scene.environment = light.texture;
  scene.environmentIntensity = 0.42;
  const sun = new DirectionalLight(0xfff4e6, 2.6);
  sun.position.set(0.35, 1, 0.45).multiplyScalar(reach * 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 4 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = reach / 400;
  sun.shadow.radius = 4;
  scene.add(new HemisphereLight(0xdfe9ff, 0x3a3f45, 0.35), sun);
  return () => { light.dispose(); sun.dispose(); };
}

function stage(canvas: HTMLCanvasElement, reach: number) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new Scene(), camera = new PerspectiveCamera(42, 1, 1, 1500);
  const dim = lights(renderer, scene, reach), plain = weak(renderer);
  const controls = new OrbitControls(camera, canvas);
  controls.maxPolarAngle = Math.PI / 2 - 0.05;
  controls.enablePan = false;
  // Draws only when something changed, so an open page does not drain the phone.
  let queued = 0, step: ((now: number) => boolean) | null = null;
  const draw = () => { if (!queued) queued = requestAnimationFrame((now) => { queued = 0; const more = step?.(now) ?? false; renderer.render(scene, camera); if (more) draw(); else step = null; }); };
  controls.addEventListener("change", draw);
  const fit = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(plain ? 1 : 2, devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  };
  const watch = new ResizeObserver(fit);
  watch.observe(canvas);
  return {
    scene, camera, controls, draw, animate(f: (now: number) => boolean) { step = f; draw(); },
    dispose() {
      cancelAnimationFrame(queued); queued = -1;
      watch.disconnect(); controls.dispose(); clear(scene); dim(); renderer.dispose();
    },
  };
}
function clear(o: Object3D) {
  o.traverse((x) => {
    const { geometry, material } = x as Partial<Mesh>;
    geometry?.dispose();
    for (const m of Array.isArray(material) ? material : material ? [material] : []) { (m as SpriteMaterial).map?.dispose(); m.dispose(); }
  });
  o.clear();
}

const STARTS = [[-10, 63], [-10, -63]] as const;
const SPEED = 38; // inches a second, only so the replay is easy to follow

export function fieldView(canvas: HTMLCanvasElement) {
  const s = stage(canvas, 125);
  s.scene.add(field());
  const robots = new Group();
  s.scene.add(robots);
  const look = (from: "audience" | "above" | "red" | "blue") => {
    const narrow = canvas.clientWidth < canvas.clientHeight * 1.25 ? 1.35 : 1;
    const [x, y, z] = { audience: [0, 125, 175], above: [0, 225, 1], red: [-205, 110, 0], blue: [205, 110, 0] }[from];
    s.camera.position.set(x! * narrow, y! * narrow, z! * narrow);
    s.controls.target.set(0, 6, 0);
    s.controls.update();
    s.draw();
  };
  look("audience");
  let runs: { body: Group; points: Vector3[]; length: number }[] = [];
  const place = (r: (typeof runs)[number], done: number) => {
    let left = done;
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1]!, b = r.points[i]!, d = a.distanceTo(b);
      if (left <= d || i === r.points.length - 1) {
        r.body.position.copy(a).lerp(b, d ? Math.min(1, left / d) : 1);
        // Face where it is heading, measured a little further on so a shaky line does not make it twitch.
        const ahead = r.points[Math.min(r.points.length - 1, i + 2)]!;
        if (ahead.distanceTo(a) > 0.5) r.body.rotation.y = Math.atan2(a.x - ahead.x, a.z - ahead.z);
        return;
      }
      left -= d;
    }
  };
  return {
    look,
    set(list: FieldRobot[]) {
      clear(robots);
      runs = [];
      const seat = { red: 0, blue: 0 };
      for (const r of list) {
        const paint = r.color === "red" ? RED : BLUE, side = r.color === "red" ? 1 : -1;
        const body = robot(r, paint);
        const name = label(String(r.team), paint);
        name.position.y = 26;
        body.add(name);
        const points = (r.path ?? []).flatMap((stroke) => stroke.flatMap((_, i) => (i % 2 ? [] : [new Vector3(side * (stroke[i]! * 0.144 - HALF), 0, side * (stroke[i + 1]! * 0.144 - HALF))])));
        const [x, z] = STARTS[seat[r.color]++ % 2]!;
        if (points.length > 1) {
          for (const p of points) { p.x = Math.max(-63, Math.min(63, p.x)); p.z = Math.max(-63, Math.min(63, p.z)); }
          // Points on top of each other have no direction, which a tube cannot follow.
          const bends = points.filter((p, i) => !i || p.distanceTo(points[i - 1]!) > 0.4).map((p) => p.clone().setY(0.4));
          if (bends.length > 1) {
            const line = new Mesh(new TubeGeometry(new CatmullRomCurve3(bends), Math.min(240, bends.length * 4), 0.55, 6), solid(r.color === "red" ? RED_PATH : BLUE_PATH, { rough: 0.8 }));
            line.receiveShadow = true;
            robots.add(line);
          }
          const run = { body, points, length: points.reduce((n, p, i) => n + (i ? p.distanceTo(points[i - 1]!) : 0), 0) };
          runs.push(run);
          place(run, 0);
        } else {
          body.position.set(side * x, 0, side * z);
          body.rotation.y = side * z > 0 ? 0 : Math.PI;
        }
        robots.add(body);
      }
      s.draw();
    },
    /** Keeps robots where they are on their auto path at that many seconds into the match. Null stops. */
    follow(seconds: (() => number) | null) {
      s.animate(() => {
        if (!seconds) return false;
        const t = seconds();
        // A long path speeds up enough to finish inside the 30 seconds of auto.
        for (const r of runs) place(r, Math.min(r.length, t * Math.max(SPEED, r.length / 28)));
        return t < 31;
      });
    },
    play(done: () => void) {
      let begun = 0;
      s.animate((now) => {
        begun ||= now;
        const gone = ((now - begun) / 1000) * SPEED;
        for (const r of runs) place(r, Math.min(r.length, gone));
        if (runs.some((r) => gone < r.length)) return true;
        done();
        return false;
      });
    },
    dispose: s.dispose,
  };
}

/** One robot on its own, slowly turned by hand. */
export function robotView(canvas: HTMLCanvasElement) {
  const s = stage(canvas, 22);
  const table = new Mesh(new PlaneGeometry(200, 200), new ShadowMaterial({ opacity: 0.4 }));
  table.rotation.x = -Math.PI / 2;
  table.receiveShadow = true;
  s.scene.add(table);
  s.camera.position.set(24, 22, -30);
  s.controls.target.set(0, 7, 0);
  s.controls.update();
  const holder = new Group();
  s.scene.add(holder);
  return { set(look: RobotLook) { clear(holder); holder.add(robot(look, 0xffd60a)); s.draw(); }, dispose: s.dispose };
}

/** Small pictures of stand-in robots, all drawn with one renderer. Used by the demo. */
export function robotPhotos(looks: (RobotLook & { hue: number })[]): string[] {
  const canvas = document.createElement("canvas");
  const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(320, 320, false);
  renderer.setClearColor(0xd9dcd6);
  const camera = new PerspectiveCamera(34, 1, 1, 300), scene = new Scene(), holder = new Group();
  camera.position.set(27, 24, -34);
  camera.lookAt(0, 6.5, 0);
  const dim = lights(renderer, scene, 22);
  const table = new Mesh(new PlaneGeometry(200, 200), new ShadowMaterial({ opacity: 0.3 }));
  table.rotation.x = -Math.PI / 2;
  table.receiveShadow = true;
  scene.add(holder, table);
  const out = looks.map((look) => {
    holder.add(robot(look, new Color().setHSL(look.hue, 0.75, 0.48).getHex()));
    renderer.render(scene, camera);
    clear(holder);
    return canvas.toDataURL("image/jpeg", 0.85);
  });
  clear(scene); dim();
  renderer.dispose();
  return out;
}
