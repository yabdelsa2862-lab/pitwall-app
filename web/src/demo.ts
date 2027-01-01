import { MATCH_SECONDS, type Now } from "../../shared/clock.ts";
import { encodeMesh, reduce } from "../../shared/mesh.ts";
import {
  defaultForm, entryId, MODEL_QUESTION, pickId, pitId, type AllianceScore, type EventData, type EventMatch, type EventTeam, type Kind, type PathStrokes, type PitValue, type Session,
} from "../../shared/model.ts";
import { makePlan } from "../../shared/schedule.ts";
import { biobuzz } from "../../shared/seasons/2026-biobuzz.ts";
import { putDemoEvent, putDocs, startDemo, state } from "./store.ts";

/** A made-up team half-way through a made-up event, with everything filled in. It lives in memory only. */
const CODE = "DEMO", YEAR = 2026, PLAYED = 18, GAP = 7 * 60_000;
// Looked up on FTCScout on 2027-01-01: no real team had any of these names, and real numbers stop far below 90001.
const TEAMS = ["Honeycomb Robotics", "Static Shock", "Bolt Cutlery", "Torque of the Town", "Null Pointers", "Pollen Nation", "Rusty Bolts", "Burnt Toast Robotics", "Servo Lining", "The Squeaky Casters",
  "Unplugged Again", "Three Left Wheels", "Duct Tape Dynasty", "Tangled Tethers", "Stripped Threads", "Wing It", "Quantum Bees", "Forgot the Charger", "Zip Tie Heroes", "Sting Theory"];
const FIRST = 90001, OWN = 90001;
const SCOUTS = ["Ana", "Ben", "Chloe", "Dev", "Ella"];

/** The same numbers every time, so the demo always looks the same. */
function dice(seed: number) {
  let a = seed;
  const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { chance: (p: number) => next() < p, int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)), near: (x: number) => Math.max(0, Math.round(x + (next() + next() + next() - 1.5) * (0.6 + x * 0.35))), next };
}

interface Robot { skill: number; tips: number; auto: number; flower: number; garden: number; park: number; drive: number; defends: boolean }
type Values = Record<string, number>;

function build() {
  const d = dice(27);
  const numbers = TEAMS.map((_, i) => FIRST + i);
  const robots = new Map<number, Robot>(numbers.map((n, i) => {
    const skill = n === OWN ? 0.78 : ((i * 7) % TEAMS.length) / (TEAMS.length - 1);
    return [n, { skill, tips: skill * 2.6, auto: skill * 0.9, flower: 1 + skill * 4 * d.next(), garden: d.int(0, 6), park: 0.35 + skill * 0.6, drive: Math.max(1, Math.min(5, Math.round(1.5 + skill * 3.4))), defends: i % 5 === 3 }];
  }));

  const order: number[][] = [];
  const used = new Map(numbers.map((n) => [n, 0])), met = new Map<string, number>();
  for (let m = 0; m < 30; m++) {
    // Whoever has played least goes next, with new faces first and nobody twice in a row where possible.
    const four: number[] = [], last = order.at(-1) ?? [];
    while (four.length < 4) {
      const cost = (n: number) => used.get(n)! * 10 + (last.includes(n) ? 15 : 0) + four.reduce((s, o) => s + (met.get(`${Math.min(n, o)}-${Math.max(n, o)}`) ?? 0) * 6, 0) + d.next() * 3;
      four.push(numbers.filter((n) => !four.includes(n)).map((n) => [cost(n), n] as const).sort((a, b) => a[0] - b[0])[0]![1]);
    }
    for (const n of four) { used.set(n, used.get(n)! + 1); for (const o of four) if (n < o) met.set(`${n}-${o}`, (met.get(`${n}-${o}`) ?? 0) + 1); }
    order.push(four);
  }

  const start = Date.now() - PLAYED * GAP;
  const results: { values: Map<number, Values>; score: { red: AllianceScore; blue: AllianceScore } }[] = [];
  const matches = order.map((four, i): EventMatch => {
    const red = four.slice(0, 2), blue = four.slice(2);
    const values = new Map(four.map((n): [number, Values] => {
      const r = robots.get(n)!, out = i === 6 && n === four[3], broke = !out && i % 9 === 4 && n === four[1], part = broke ? 0.35 : 1;
      if (out) return [n, { noShow: 1 }];
      const teleTips = d.near(r.tips * part), autoTips = d.chance(r.auto) ? 1 : 0;
      return [n, {
        autoLeave: d.chance(0.55 + r.skill * 0.45) ? 1 : 0, autoPark: d.chance(r.park * 0.8) ? 1 : 0, autoTips, autoLaunched: autoTips * 6 + d.int(0, 4),
        teleTips, teleLaunched: teleTips * 8 + d.int(0, 7), cellLeft: d.int(0, 5), flower: d.near(r.flower * part), nectarBonus: d.chance(r.skill * 0.5) ? 1 : 0, garden: d.near(r.garden * part),
        telePark: !broke && d.chance(r.park) ? 1 : 0, driving: broke ? Math.max(1, r.drive - 1) : r.drive, defense: r.defends ? d.int(2, 5) : 0, fouls: d.chance(0.2) ? d.int(1, 2) : 0, ...(broke ? { broke: 1 } : {}),
      }];
    }));
    const add = (teams: number[], id: string) => teams.reduce((s, t) => s + (values.get(t)![id] ?? 0), 0);
    const score = (own: number[], other: number[]): AllianceScore => {
      const at = (k: number, id: string) => values.get(own[k]!)![id] ?? 0;
      const autoLeavePoints = add(own, "autoLeave") * 3, autoParkPoints = add(own, "autoPark") * 5, dcParkPoints = add(own, "telePark") * 5;
      const autoHiveTips = add(own, "autoTips"), dcHiveTips = add(own, "teleTips"), dcFlowerPoints = add(own, "flower") * 2 + add(own, "nectarBonus") * 5;
      const autoPoints = autoLeavePoints + autoParkPoints + autoHiveTips * 20, dcPoints = dcHiveTips * 20 + add(own, "cellLeft") * 2 + dcFlowerPoints + add(own, "garden") + dcParkPoints;
      const penaltyPointsByOpp = add(other, "fouls") * 5;
      return {
        autoLeave1: at(0, "autoLeave") * 3, autoLeave2: at(1, "autoLeave") * 3, autoParkPoints1: at(0, "autoPark") * 5, autoParkPoints2: at(1, "autoPark") * 5,
        dcParkPoints1: at(0, "telePark") * 5, dcParkPoints2: at(1, "telePark") * 5, autoLeavePoints, autoParkPoints, dcParkPoints, autoHiveTips, dcHiveTips,
        dcHivePollenNectar: add(own, "cellLeft"), dcFlowerPoints, dcGardenPollenNectar: add(own, "garden"), tips: autoHiveTips + dcHiveTips, autoPoints, dcPoints,
        penaltyPointsByOpp, totalPointsNp: autoPoints + dcPoints, totalPoints: autoPoints + dcPoints + penaltyPointsByOpp,
      };
    };
    const result = { values, score: { red: score(red, blue), blue: score(blue, red) } };
    results.push(result);
    const played = i < PLAYED;
    return { id: `q${i + 1}`, label: `Q${i + 1}`, level: "qual", order: i + 1, played, time: new Date(start + i * GAP).toISOString(), red, blue, ...(played ? { score: result.score } : {}) };
  });

  const event = (): EventData => ({ season: YEAR, code: CODE, name: "Demo Qualifier", start: new Date(start).toISOString().slice(0, 10), teams: standings(numbers, matches), matches: [...matches], fetchedAt: Date.now() });
  return { d, numbers, robots, matches, results, event };
}

function standings(numbers: number[], matches: EventMatch[]): EventTeam[] {
  const rows = numbers.map((number, i) => {
    let wins = 0, losses = 0, ties = 0, points = 0, np = 0;
    for (const m of matches) {
      if (!m.score) continue;
      const mine = m.red.includes(number) ? "red" : m.blue.includes(number) ? "blue" : null;
      if (!mine) continue;
      const a = m.score[mine], b = m.score[mine === "red" ? "blue" : "red"];
      if (a.totalPoints! > b.totalPoints!) { wins++; points += 3; } else if (a.totalPoints! < b.totalPoints!) losses++; else { ties++; points++; }
      points += biobuzz.bonusRp.filter((r) => r.earned(a)).length;
      np += a.totalPointsNp!;
    }
    const n = wins + losses + ties;
    return { number, name: TEAMS[i]!, place: "Demo City", wins, losses, ties, rp: n ? points / n : 0, np };
  });
  const ranked = [...rows].sort((a, b) => b.rp - a.rp || b.np - a.np);
  return rows.map(({ np: _, ...r }) => ({ ...r, rank: ranked.findIndex((x) => x.number === r.number) + 1 }));
}

const PATHS: PathStrokes[] = [
  [[430, 930, 300, 860, 260, 640, 300, 520]], [[430, 70, 280, 130, 130, 200, 90, 260, 250, 330]], [[70, 560, 200, 560, 270, 480, 290, 380], [290, 380, 160, 240, 90, 230]],
  [[430, 930, 330, 900, 180, 900, 120, 780]], [[70, 430, 230, 420, 270, 560, 200, 700, 90, 720]],
];
const NOTES = ["Very smooth driver. Practices every day.", "Battery came loose twice, now zip tied.", "Wants to start on the audience side.", "Intake jams when balls stack up.", "Friendly pit crew, happy to share auto.", "New shooter since last week.", "Slow to turn, strong pusher.", "Auto only works from one side."];
const WATCHED = ["Fast cycles", "Missed the first tip, then steady", "Lost connection for a few seconds", "Great at flowers", "Blocked us a lot", "Parked with one second left"];

/** A small robot with a lift, to show what an added 3D model looks like. */
function ownModel(): string {
  const p: number[] = [], c: number[] = [], t: number[] = [];
  const box = (x: number, y: number, z: number, w: number, h: number, l: number, paint: number[]) => {
    const n = p.length / 3;
    for (let i = 0; i < 8; i++) { p.push(x + ((i & 1) - 0.5) * w, y + ((i >> 1) & 1) * h, z + ((i >> 2) - 0.5) * l); c.push(...paint); }
    for (const i of [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]) t.push(n + i);
  };
  const dark = [38, 42, 48], metal = [176, 182, 190], gold = [255, 200, 20], green = [50, 160, 90];
  for (const x of [-7.5, 7.5]) for (const z of [-5.5, 5.5]) box(x, 0, z, 2, 4, 4, dark);
  box(0, 2, 0, 13, 2, 16, metal); box(0, 4, 1, 11, 4, 9, dark); box(-6, 4, 3, 1, 13, 1.5, metal); box(6, 4, 3, 1, 13, 1.5, metal); box(0, 16, 3, 13, 1, 1.5, metal);
  box(0, 10, -1, 9, 4, 7, gold); box(0, 2, -8.4, 12, 2, 1.6, green); box(-7.2, 5, -1, 0.5, 4, 12, gold); box(7.2, 5, -1, 0.5, 4, 12, gold);
  return encodeMesh(reduce(p, c, t));
}

const PIT = new Set(defaultForm.questions.map((q) => q.id));

export async function openDemo(): Promise<void> {
  if (state.demo) return;
  const { d, numbers, robots, matches, results, event } = build();
  const members = [{ id: "you", name: "You", role: "lead" as const }, ...SCOUTS.map((name) => ({ id: name.toLowerCase(), name, role: "scout" as const }))];
  const session: Session = { me: members[0]!, members, workspace: { id: "demo", name: TEAMS[0]!, team: OWN, joinCode: "DEMO0-DEMO0-DEMO0-DEMO0" } };
  startDemo(session, () => clearInterval(clock));

  const docs: { kind: Kind; id: string; data: unknown }[] = [{ kind: "config", id: "main", data: { season: YEAR, event: CODE } }];
  const plan = makePlan(matches, members.map((m) => m.id), OWN);
  docs.push({ kind: "plan", id: CODE, data: plan });
  const looks = numbers.map((n, i) => {
    const r = robots.get(n)!, drivetrain = ["Mecanum", "Mecanum", "Tank", "Mecanum", "Swerve"][i % 5]!;
    const roles = [...(r.tips > 0.8 ? ["Launch into hive"] : []), ...(r.flower > 2 || r.tips <= 0.8 ? ["Score in flowers"] : []), ...(r.garden > 3 ? ["Fill garden"] : []), ...(r.defends ? ["Play defense"] : [])];
    return { n, i, r, drivetrain, roles };
  });
  // Two teams are left for the visitor to fill in.
  const visited = looks.slice(0, -2);
  const pit = (n: number, q: string, value: PitValue) => { if (PIT.has(q) || q === MODEL_QUESTION) docs.push({ kind: "pit", id: pitId(CODE, n, q), data: { value } }); };
  for (const { n, i, r, drivetrain, roles } of visited) {
    pit(n, "drivetrain", drivetrain); pit(n, "roles", roles); pit(n, "autoPath", PATHS[i % PATHS.length]!);
    pit(n, "autoReliable", Math.max(1, Math.min(5, Math.round(1 + r.auto * 4.4)))); pit(n, "capacity", Math.round(biobuzz.carry.limit * (0.5 + r.skill / 2))); pit(n, "notes", NOTES[i % NOTES.length]!);
  }
  pit(OWN, MODEL_QUESTION, ownModel());

  const scouted = (i: number) => {
    const m = matches[i]!;
    return [...m.red, ...m.blue].flatMap((n, k) => {
      const v = { ...results[i]!.values.get(n)! }, who = plan.slots[m.id]?.[k] ?? SCOUTS[(i + k) % SCOUTS.length]!.toLowerCase();
      // People miscount now and then. Setup, Data check is where a lead finds that.
      if (d.chance(0.06)) v.garden = (v.garden ?? 0) + 2;
      if (d.chance(0.04)) v.telePark = v.telePark ? 0 : 1;
      const kept = Object.fromEntries(Object.entries(v).filter(([, x]) => x));
      const note = v.noShow ? "Never came to the field" : v.broke ? "Stopped moving half-way" : d.chance(0.3) ? WATCHED[d.int(0, WATCHED.length - 1)] : undefined;
      return [{ kind: "entry" as const, id: entryId(CODE, m.id, n, who), data: { v: kept, ...(note ? { note } : {}) } }];
    });
  };
  for (let i = 0; i < PLAYED; i++) docs.push(...scouted(i));
  const best = looks.filter((l) => l.n !== OWN).sort((a, b) => b.r.skill - a.r.skill);
  best.slice(0, 9).forEach((l, k) => docs.push({ kind: "pick", id: pickId(CODE, l.n), data: { order: k + 1, status: k === 1 ? "taken" : k === 4 ? "declined" : "open" } }));
  docs.push({ kind: "pick", id: pickId(CODE, best.at(-1)!.n), data: { order: null, status: "avoid" } });

  // The event keeps going while somebody looks around: a match plays, its result is posted, the next one starts.
  let on = PLAYED, began = Date.now();
  const save = (elapsed: number, running: boolean) => {
    const s = results[on]!.score, done = Math.floor((elapsed / MATCH_SECONDS) * 12) / 12;
    const part = (n: number) => (elapsed >= MATCH_SECONDS ? n : Math.round(n * done));
    const now: Now = { match: matches[on]!.id, elapsed, running, score: { red: part(s.red.totalPoints!), blue: part(s.blue.totalPoints!) } };
    putDocs([{ kind: "now", id: CODE, data: now }]);
  };
  const clock = setInterval(() => {
    const t = (Date.now() - began) / 1000;
    if (t < MATCH_SECONDS) return save(t, true);
    if (t < MATCH_SECONDS + 12) return save(MATCH_SECONDS, false);
    if (on >= matches.length - 1) return clearInterval(clock);
    matches[on] = { ...matches[on]!, played: true, score: results[on]!.score };
    putDemoEvent(event());
    putDocs(scouted(on));
    on++;
    began = Date.now();
    save(0, true);
  }, 6000);
  putDemoEvent(event());
  putDocs(docs);
  save(0, true);

  try {
    const { robotPhotos } = await import("./three/view.ts");
    const photos = robotPhotos(visited.map((l) => ({ team: l.n, drivetrain: l.drivetrain, launches: l.roles.includes("Launch into hive"), hue: (l.i * 0.17) % 1 })));
    if (state.demo) putDocs(photos.map((value, k) => ({ kind: "pit" as const, id: pitId(CODE, visited[k]!.n, "photo"), data: { value } })));
  } catch { /* No 3D on this device, so the demo has no pictures. */ }
}
