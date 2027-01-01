import type { EventMatch, Plan } from "./model.ts";

/** The four robots of a match in the order a plan lists them. */
export const seats = (m: EventMatch) => [m.red[0], m.red[1], m.blue[0], m.blue[1]] as const;

/**
 * Shares robots out between scouts. Scouts work in shifts of `shift` matches and then rotate, so
 * nobody watches a robot for a whole day. Our own robot is skipped. With fewer than four scouts,
 * some robots are left open rather than doubling anybody up.
 */
export function makePlan(matches: EventMatch[], scouts: string[], ownTeam: number, shift = 5): Plan {
  const slots: Plan["slots"] = {};
  if (!scouts.length) return { slots };
  let next = 0;
  let crew: string[] = [];
  matches.forEach((m, i) => {
    if (i % shift === 0) {
      const size = Math.min(4, scouts.length);
      crew = Array.from({ length: size }, (_, k) => scouts[(next + k) % scouts.length]!);
      next = (next + size) % scouts.length;
    }
    // Rotating by match shares the open robots and the alliance colors around the crew.
    const free = crew.map((_, k) => crew[(k + i) % crew.length]!);
    slots[m.id] = seats(m).map((t) => (t === ownTeam ? null : free.shift() ?? null));
  });
  return { slots };
}
