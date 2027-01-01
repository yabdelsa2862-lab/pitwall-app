import type { AllianceScore, Entry, EventData, EventMatch } from "./model.ts";
import type { Color, Season } from "./season.ts";

export interface EntryRow { match: string; team: number; scout: string; entry: Entry }
export interface Robot { values: Record<string, number>; auto: number; teleop: number; total: number; scouts: number; noShow: boolean }

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}
function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

const key = (match: string, team: number) => `${match}/${team}`;

/** Merges every scout's view of one robot in one match: counts are averaged, toggles go to a vote. */
export function consensus(rows: EntryRow[], season: Season): Map<string, Robot> {
  const groups = new Map<string, EntryRow[]>();
  for (const r of rows) {
    const k = key(r.match, r.team);
    const list = groups.get(k);
    if (list) list.push(r); else groups.set(k, [r]);
  }
  const out = new Map<string, Robot>();
  for (const [k, list] of groups) {
    const robot: Robot = { values: {}, auto: 0, teleop: 0, total: 0, scouts: list.length, noShow: false };
    for (const f of season.fields) {
      const avg = mean(list.map((r) => r.entry.v[f.id] ?? 0));
      const value = f.kind === "toggle" ? (avg >= 0.5 ? 1 : 0) : avg;
      robot.values[f.id] = value;
      if (f.points && f.phase !== "observe") robot[f.phase] += value * f.points;
    }
    robot.total = robot.auto + robot.teleop;
    robot.noShow = robot.values.noShow === 1;
    out.set(k, robot);
  }
  return out;
}

export interface Opr { total: number; auto: number; teleop: number }

/** Solves the symmetric positive-definite system A x = b for several right-hand sides. */
function solve(a: number[][], b: number[][]): number[][] {
  const n = a.length;
  const m = a.map((row, i) => [...row, ...b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    const p = m[col]!;
    for (let r = col + 1; r < n; r++) {
      const row = m[r]!;
      const f = row[col]! / p[col]!;
      if (f) for (let c = col; c < row.length; c++) row[c]! -= f * p[c]!;
    }
  }
  const width = b[0]?.length ?? 0;
  const x: number[][] = Array.from({ length: n }, () => Array<number>(width).fill(0));
  for (let r = n - 1; r >= 0; r--) {
    for (let w = 0; w < width; w++) {
      let sum = m[r]![n + w]!;
      for (let c = r + 1; c < n; c++) sum -= m[r]![c]! * x[c]![w]!;
      x[r]![w] = sum / m[r]![r]!;
    }
  }
  return x;
}

/**
 * Offensive power rating: each team's share of its alliances' penalty-free scores. `ridge` pulls
 * teams with few matches toward the event average, so three matches do not produce wild numbers.
 */
export function opr(matches: EventMatch[], ridge = 1): Map<number, Opr> {
  const rows: { teams: number[]; y: number[] }[] = [];
  for (const m of matches) {
    if (m.level !== "qual" || !m.score) continue;
    for (const color of ["red", "blue"] as const) {
      const s = m.score[color];
      rows.push({ teams: m[color], y: [s.totalPointsNp ?? 0, s.autoPoints ?? 0, s.dcPoints ?? 0] });
    }
  }
  const teams = [...new Set(rows.flatMap((r) => r.teams))].sort((a, b) => a - b);
  if (!teams.length) return new Map();
  const index = new Map(teams.map((t, i) => [t, i]));
  const slots = rows.reduce((n, r) => n + r.teams.length, 0);
  const avg = [0, 1, 2].map((w) => rows.reduce((n, r) => n + r.y[w]!, 0) / slots);
  const a = teams.map((_, i) => teams.map((_, j) => (i === j ? ridge + 1e-9 : 0)));
  const b = teams.map(() => avg.map((v) => v * ridge));
  for (const r of rows) {
    const ids = r.teams.map((t) => index.get(t)!);
    for (const i of ids) {
      for (const j of ids) a[i]![j]! += 1;
      r.y.forEach((v, w) => { b[i]![w]! += v; });
    }
  }
  const x = solve(a, b);
  return new Map(teams.map((t, i) => [t, { total: x[i]![0]!, auto: x[i]![1]!, teleop: x[i]![2]! }]));
}

export interface TeamStats {
  team: number; name: string; rank?: number;
  scouted: number; mean: number | null; median: number; best: number; spread: number;
  auto: number; teleop: number;
  fields: Record<string, number>;
  broke: number; noShows: number;
  opr?: Opr;
  /** Our single best guess at the points this robot adds, or null with nothing to go on. */
  rating: number | null;
  byMatch: { match: EventMatch; robot: Robot }[];
}

export function teamStats(event: EventData, rows: EntryRow[], season: Season): Map<number, TeamStats> {
  const robots = consensus(rows, season);
  const oprs = opr(event.matches);
  const out = new Map<number, TeamStats>();
  for (const t of event.teams) {
    const all = event.matches.flatMap((match) => {
      const robot = robots.get(key(match.id, t.number));
      return robot ? [{ match, robot }] : [];
    }).sort((a, b) => a.match.order - b.match.order);
    // Only matches somebody actually watched count. An unscouted match is unknown, not a zero.
    const seen = all.filter((m) => !m.robot.noShow);
    const totals = seen.map((m) => m.robot.total);
    const fields: Record<string, number> = {};
    for (const f of season.fields) {
      // Ratings use 0 for "not rated", so they must not drag the average down.
      const values = seen.map((m) => m.robot.values[f.id]!).filter((v) => f.kind !== "rating" || v > 0);
      fields[f.id] = mean(values);
    }
    const scoutedMean = seen.length ? mean(totals) : null;
    const teamOpr = oprs.get(t.number);
    const official = teamOpr?.total ?? t.seasonOpr;
    // Trust our own scouting more as it accumulates: half weight at two matches, 75% at six.
    const w = seen.length / (seen.length + 2);
    out.set(t.number, {
      team: t.number, name: t.name, rank: t.rank,
      scouted: seen.length, mean: scoutedMean, median: median(totals),
      best: totals.length ? Math.max(...totals) : 0, spread: stdev(totals),
      auto: mean(seen.map((m) => m.robot.auto)), teleop: mean(seen.map((m) => m.robot.teleop)),
      fields, broke: seen.filter((m) => m.robot.values.broke === 1).length, noShows: all.length - seen.length,
      opr: teamOpr,
      rating: scoutedMean === null ? (official ?? null) : official === undefined ? scoutedMean : w * scoutedMean + (1 - w) * official,
      byMatch: all,
    });
  }
  return out;
}

export interface Prediction { red: number; blue: number; redWin: number }

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804 * Math.exp((-z * z) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}

/** How far alliance scores usually land from the sum of their robots' ratings. */
export function scoreNoise(matches: EventMatch[], rating: (team: number) => number | null): number {
  const errors: number[] = [];
  for (const m of matches) {
    if (!m.score) continue;
    for (const c of ["red", "blue"] as const) {
      const parts = m[c].map(rating);
      if (parts.every((p) => p !== null)) errors.push((m.score[c].totalPointsNp ?? 0) - parts.reduce((a, b) => a + b!, 0));
    }
  }
  // Ratings are fitted to these same matches, so the raw error is too optimistic early on.
  if (errors.length < 8) return 30;
  return Math.max(12, Math.sqrt(mean(errors.map((e) => e * e))) * 1.25);
}

export function predict(match: Pick<EventMatch, Color>, rating: (team: number) => number | null, noise: number): Prediction | null {
  const sum = (teams: number[]) => {
    const parts = teams.map(rating);
    return parts.length && parts.every((p) => p !== null) ? parts.reduce((a, b) => a + b!, 0) : null;
  };
  const red = sum(match.red);
  const blue = sum(match.blue);
  if (red === null || blue === null) return null;
  return { red, blue, redWin: normalCdf((red - blue) / (noise * Math.SQRT2)) };
}

export interface Mismatch { match: EventMatch; color: Color; team?: number; label: string; scouted: number; official: number }
export interface ScoutScore { scout: string; entries: number; checked: number; correct: number }

/** Compares entries with the official breakdown: who is accurate, and which entries need a second look. */
export function verify(event: EventData, rows: EntryRow[], season: Season): { mismatches: Mismatch[]; scouts: ScoutScore[] } {
  const robots = consensus(rows, season);
  const mismatches: Mismatch[] = [];
  const scouts = new Map<string, ScoutScore>();
  const byRobot = Map.groupBy(rows, (r) => key(r.match, r.team));
  for (const r of rows) {
    const s = scouts.get(r.scout) ?? { scout: r.scout, entries: 0, checked: 0, correct: 0 };
    s.entries++;
    scouts.set(r.scout, s);
  }
  const total = (values: Record<string, number>, ids: string[]) => ids.reduce((n, id) => n + (values[id] ?? 0), 0);
  for (const match of event.matches) {
    if (!match.score) continue;
    for (const color of ["red", "blue"] as const) {
      const score: AllianceScore = match.score[color];
      const pair = match[color].map((t) => robots.get(key(match.id, t)));
      for (const check of season.checks) {
        if (check.scope === "alliance") {
          if (pair.length < 2 || pair.some((p) => !p)) continue;
          const official = check.official(score, 0);
          const scouted = pair.reduce((n, p) => n + total(p!.values, check.fields), 0);
          if (official !== undefined && Math.abs(scouted - official) > 0.5) {
            mismatches.push({ match, color, label: check.label, scouted, official });
          }
          continue;
        }
        match[color].forEach((team, station) => {
          if (station > 1) return;
          const official = check.official(score, station as 0 | 1);
          const robot = robots.get(key(match.id, team));
          if (official === undefined || Number.isNaN(official) || !robot) return;
          for (const r of byRobot.get(key(match.id, team)) ?? []) {
            const s = scouts.get(r.scout)!;
            s.checked++;
            if (total(r.entry.v, check.fields) === official) s.correct++;
          }
          const scouted = total(robot.values, check.fields);
          if (scouted !== official) mismatches.push({ match, color, team, label: check.label, scouted, official });
        });
      }
    }
  }
  return { mismatches, scouts: [...scouts.values()].sort((a, b) => b.entries - a.entries) };
}
