import { useEffect, useMemo } from "react";
import { scoreNoise, teamStats, type EntryRow, type TeamStats } from "../../shared/analytics.ts";
import { defaultForm, type EventData, type PitForm, type Pick } from "../../shared/model.ts";
import { currentSeason, seasons } from "../../shared/seasons/index.ts";
import type { Season } from "../../shared/season.ts";
import { cachedEvent, getDoc, listDocs, refreshEvent, state, useStore } from "./store.ts";

export interface Data {
  version: number; season: Season; code: string | null; event: EventData | null;
  entries: EntryRow[]; stats: Map<number, TeamStats>; noise: number;
  rating: (team: number) => number | null;
  form: PitForm; picks: Map<number, Pick>; isLead: boolean; me: string; own: number;
}

function loadEvent(season: number, code: string | null): EventData | null {
  if (!code) return null;
  if (code.startsWith("X-")) {
    const custom = getDoc("custom", code);
    return custom ? { season, code, fetchedAt: Date.now(), ...custom } : null;
  }
  return cachedEvent(season, code) ?? null;
}

let last: Data | null = null;
/** Everything the screens derive from the raw records. Computed once per store change and shared. */
export function useData(): Data {
  const version = useStore();
  return useMemo(() => {
    if (last?.version === version) return last;
    const config = getDoc("config", "main");
    const season = seasons[config?.season ?? currentSeason.year] ?? currentSeason;
    const code = config?.event ?? null;
    const event = loadEvent(season.year, code);
    const entries: EntryRow[] = code ? listDocs("entry", `${code}/`).map(({ id, data }) => {
      const [, match, team, scout] = id.split("/");
      return { match: match!, team: Number(team), scout: scout!, entry: data };
    }) : [];
    const stats = event ? teamStats(event, entries, season) : new Map<number, TeamStats>();
    const rating = (t: number) => stats.get(t)?.rating ?? null;
    return (last = {
      version, season, code, event, entries, stats, rating, noise: event ? scoreNoise(event.matches, rating) : 30,
      form: getDoc("form", String(season.year)) ?? defaultForm,
      picks: new Map(code ? listDocs("pick", `${code}/`).map((p) => [Number(p.id.split("/")[1]), p.data]) : []),
      isLead: state.session?.me.role === "lead", me: state.session?.me.id ?? "", own: state.session?.workspace.team ?? 0,
    });
  }, [version]);
}

/** Keeps the official schedule, scores and rankings current while the app is open. */
export function useEventRefresh(season: number, code: string | null) {
  useEffect(() => {
    if (!code || code.startsWith("X-")) return;
    const go = () => { if (!document.hidden) refreshEvent(season, code).catch(() => {}); };
    go();
    const t = setInterval(go, 90_000);
    addEventListener("online", go);
    return () => { clearInterval(t); removeEventListener("online", go); };
  }, [season, code]);
}

/** "match/team" for every robot somebody has scouted. */
export const scoutedRobots = (d: Data) => new Set(d.entries.map((e) => `${e.match}/${e.team}`));
export const memberName = (id: string) => state.session?.members.find((m) => m.id === id)?.name ?? "Former member";
