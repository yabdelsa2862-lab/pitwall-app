import type { EventMatch } from "./model.ts";

/** What is happening on the field right now, shared with the whole team. */
export interface Now {
  match: string;
  /** Seconds since the match began, at the moment this was saved. */
  elapsed: number;
  running: boolean;
  score?: { red: number; blue: number };
}
export interface Board { red: number[]; blue: number[]; clock?: number; score?: { red: number; blue: number } }

const AUTO = 30, CHANGE = 8, TELEOP = 120;
export const MATCH_SECONDS = AUTO + CHANGE + TELEOP;

/**
 * The scoreboard counts 2:30 to 2:00 for auto, 0:08 to 0:00 between periods, then 2:00 to 0:00. So the last
 * eight seconds look like the change between periods, and only what came before tells them apart.
 */
export function elapsedFrom(clock: number, before: number | null): number | null {
  if (clock > 150) return null;
  if (clock > TELEOP) return 150 - clock;
  if (clock === TELEOP) return before !== null && before > AUTO ? AUTO + CHANGE : AUTO;
  if (clock <= CHANGE) {
    if (before === null) return null;
    if (before < 45) return AUTO + CHANGE - clock;
  }
  return AUTO + CHANGE + TELEOP - clock;
}

export function phaseAt(elapsed: number): { name: string; left: number } {
  const t = Math.max(0, Math.min(MATCH_SECONDS, elapsed));
  if (t <= 0) return { name: "Ready", left: 150 };
  if (t < AUTO) return { name: "Auto", left: 150 - t };
  if (t < AUTO + CHANGE) return { name: "Drivers, pick up controllers", left: AUTO + CHANGE - t };
  if (t < MATCH_SECONDS) return { name: "Teleop", left: MATCH_SECONDS - t };
  return { name: "Match over", left: 0 };
}

/** Seconds into the match at `now`, given something saved at `savedAt`. */
export const elapsedNow = (n: Now, savedAt: number, now: number) =>
  Math.max(0, Math.min(MATCH_SECONDS, n.elapsed + (n.running ? Math.max(0, now - savedAt) / 1000 : 0)));

/** Whether a saved moment still says something about now. A match, then a few minutes until the next one. */
export const stillCurrent = (n: Now, savedAt: number, now: number) => now - savedAt < (n.running ? 8 : 20) * 60_000;

export function matchOnBoard(matches: EventMatch[], b: Board, current?: string | null): EventMatch | undefined {
  const same = matches.filter((m) => b.red.every((t) => m.red.includes(t)) && b.blue.every((t) => m.blue.includes(t)));
  // The same four can meet again in playoffs: take the one still to be played.
  // Stay with the one being followed, though: its result may be posted while it is still on the screen.
  return same.find((m) => m.id === current) ?? same.find((m) => !m.played) ?? same.at(-1);
}

/**
 * Turns scoreboard readings, about one a second, into what is happening. Everything has to be seen twice
 * before it counts, so one smudged picture cannot switch the match for the whole team.
 */
export function follower() {
  let match: string | null = null, maybe: string | null = null;
  let start: number | null = null, elapsed: number | null = null;
  let clock = -1, since = 0, off = 0;
  let score: Now["score"], seen = "";
  return {
    see(matches: EventMatch[], b: Board, now: number): Now | null {
      const again = b.clock === 150 && elapsed !== null && elapsed > 100;
      const m = matchOnBoard(matches, b, again ? null : match)?.id ?? null;
      if (m !== match) {
        if (!m || m !== maybe) { maybe = m; return null; }
        match = m; start = elapsed = null; clock = -1; score = undefined; seen = "";
      }
      maybe = null;
      if (b.score) {
        const s = `${b.score.red}-${b.score.blue}`;
        if (s === seen) score = b.score;
        seen = s;
      }
      let running = false;
      if (b.clock !== undefined) {
        if (b.clock !== clock) { clock = b.clock; since = now; }
        const e = elapsedFrom(b.clock, elapsed);
        if (e !== null) {
          // A clock that stands still means waiting to start, finished, or a paused video.
          running = e > 0 && e < MATCH_SECONDS && now - since < 2500;
          const begun = now - e * 1000;
          // The board only shows whole seconds. Hold on to the first good guess unless the video really jumped.
          if (start === null || !running) { start = begun; off = 0; }
          else if (Math.abs(begun - start) > 1600) { if (++off >= 2) { start = begun; off = 0; } } else off = 0;
          elapsed = running ? Math.max(0, Math.min(MATCH_SECONDS, (now - start) / 1000)) : e;
        }
      } else if (elapsed !== null && start !== null && elapsed > 0 && elapsed < MATCH_SECONDS) {
        elapsed = Math.min(MATCH_SECONDS, (now - start) / 1000);
        running = elapsed < MATCH_SECONDS;
      }
      return { match: match!, elapsed: elapsed ?? 0, running, ...(score ? { score } : {}) };
    },
  };
}

/** Whether the team needs to hear about `next`, given what was last saved. Keeps a match to a few dozen saves. */
export function worthSaving(next: Now, last: Now | undefined, savedAt: number, now: number): boolean {
  if (!last || last.match !== next.match || last.running !== next.running) return true;
  if (Math.abs(elapsedNow(last, savedAt, now) - next.elapsed) > 2) return true;
  if (now - savedAt > 5 * 60_000) return true;
  return JSON.stringify(last.score) !== JSON.stringify(next.score) && now - savedAt >= 4000;
}
