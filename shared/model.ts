import { MATCH_SECONDS, type Now } from "./clock.ts";
import { decodeMesh, MESH_PREFIX } from "./mesh.ts";
import { seasons } from "./seasons/index.ts";
import type { Alliances, Season } from "./season.ts";

export type Role = "lead" | "scout";
export interface Member { id: string; name: string; role: Role }
export interface Workspace { id: string; name: string; team: number; joinCode?: string }
/** Where to listen for "something changed". The topic is a secret of the team; no scouting data travels there. */
export interface Live { url: string; key: string; topic: string }
export type Provider = "github" | "google" | "apple";
export interface Session {
  me: Member; workspace: Workspace; members: Member[]; live?: Live;
  /** Set once this person has made an account. */
  username?: string;
  /** Sign-ins this site offers, and the ones this person has connected. */
  signIn?: { available: Provider[]; linked: Provider[] };
}

// ---------- Event data (from FTCScout, or typed in for a scrimmage) ----------

export interface EventTeam {
  number: number; name: string; place?: string;
  rank?: number; rp?: number; wins?: number; losses?: number; ties?: number;
  /** Season-best OPR before or during this event; a starting guess when nothing has been played. */
  seasonOpr?: number;
}
export type AllianceScore = Record<string, number>;
export interface EventMatch {
  id: string; label: string; level: "qual" | "playoff"; order: number;
  time?: string; played: boolean;
  red: number[]; blue: number[];
  score?: Alliances<AllianceScore>;
}
export interface EventData {
  season: number; code: string; name: string; start?: string; timezone?: string; finished?: boolean;
  /** The event's own video stream, when it has one. */
  stream?: string;
  teams: EventTeam[]; matches: EventMatch[];
  fetchedAt: number;
  /** True when FTCScout could not be reached and this is an older copy. */
  stale?: boolean;
}

// ---------- Synced documents ----------
// Everything a team records is a small document. Small documents are what make merging safe:
// two people only ever conflict when they edit the very same answer.

export interface Entry { v: Record<string, number>; note?: string }
export type PitKind = "short" | "long" | "number" | "yesno" | "choice" | "multi" | "stars" | "photo" | "path";
export interface PitQuestion { id: string; title: string; kind: PitKind; options?: string[] }
export interface PitForm { questions: PitQuestion[] }
/** Strokes in a 0..1000 square, flattened as x,y,x,y. */
export type PathStrokes = number[][];
export type PitValue = string | number | boolean | string[] | PathStrokes | null;
export interface PitAnswer { value: PitValue }
export type PickStatus = "open" | "avoid" | "taken" | "declined";
export interface Pick { order: number | null; status: PickStatus }
export interface Config { season: number; event: string | null }
export interface Plan { slots: Record<string, (string | null)[]> }
export interface CustomEvent { name: string; teams: EventTeam[]; matches: EventMatch[] }

export interface DocTypes {
  config: Config; form: PitForm; entry: Entry; pit: PitAnswer; pick: Pick; plan: Plan; custom: CustomEvent; now: Now;
}
export type Kind = keyof DocTypes;

export interface Change { kind: Kind; id: string; data: unknown; at: number; del?: boolean }
export interface Doc extends Change { rev: number; by: string }
export interface SyncResponse {
  cursor: number; more: boolean; docs: Doc[];
  rejected: { kind: Kind; id: string; reason: string }[];
  session: Session;
}

export const MAX_DOC_BYTES = 260_000;
export const MAX_CHANGES = 200;

const HELD = "Balls held at once";
/** How many a robot may hold, for the question about that. A lead who rewords it may be asking something else. */
export const pitLimit = (q: PitQuestion, season: Season) =>
  q.id === "capacity" && q.kind === "number" && q.title === HELD ? season.carry : undefined;

export const defaultForm: PitForm = {
  questions: [
    { id: "drivetrain", title: "Drivetrain", kind: "choice", options: ["Mecanum", "Tank", "Swerve", "Other"] },
    { id: "roles", title: "What can they do?", kind: "multi",
      options: ["Launch into hive", "Score in flowers", "Fill garden", "Play defense"] },
    { id: "autoPath", title: "Auto path", kind: "path" },
    { id: "autoReliable", title: "Auto reliability", kind: "stars" },
    { id: "capacity", title: HELD, kind: "number" },
    { id: "photo", title: "Robot photo", kind: "photo" },
    { id: "notes", title: "Anything else", kind: "long" },
  ],
};

export const entryId = (event: string, match: string, team: number, member: string) =>
  `${event}/${match}/${team}/${member}`;
export const pitId = (event: string, team: number, question: string) => `${event}/${team}/${question}`;
/** Where a robot's 3D model is kept, next to its pit answers. */
export const MODEL_QUESTION = "model3d";
export const pickId = (event: string, team: number) => `${event}/${team}`;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isStr = (x: unknown, max: number): x is string => typeof x === "string" && x.length <= max;
const isInt = (x: unknown, lo: number, hi: number): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi;
const EVENT = "[A-Z0-9_-]{1,24}";
const SLUG = "[A-Za-z0-9_-]{1,40}";
const idShapes: Record<Kind, RegExp> = {
  config: /^main$/,
  form: /^\d{4}$/,
  entry: new RegExp(`^${EVENT}/${SLUG}/\\d{1,6}/${SLUG}$`),
  pit: new RegExp(`^${EVENT}/\\d{1,6}/${SLUG}$`),
  pick: new RegExp(`^${EVENT}/\\d{1,6}$`),
  plan: new RegExp(`^${EVENT}$`),
  custom: /^X-[A-Z0-9_-]{1,22}$/,
  now: new RegExp(`^${EVENT}$`),
};
const leadOnly = new Set<Kind>(["config", "form", "pick", "plan", "custom"]);

function validEntry(d: Record<string, unknown>, season: Season): boolean {
  if (!isObj(d.v) || !(d.note === undefined || isStr(d.note, 1000))) return false;
  const fields = new Map(season.fields.map((f) => [f.id, f]));
  return Object.entries(d.v).every(([id, value]) => {
    const f = fields.get(id);
    return f !== undefined && isInt(value, 0, f.kind === "toggle" ? 1 : (f.max ?? 999));
  });
}

function validPit(value: unknown): boolean {
  if (value === null || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") {
    if (value.startsWith(MESH_PREFIX)) return decodeMesh(value) !== null;
    return value.startsWith("data:") ? /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value) : value.length <= 2000;
  }
  if (!Array.isArray(value) || value.length > 40) return false;
  return value.every((x) => isStr(x, 80)) ||
    value.every((s) => Array.isArray(s) && s.length <= 2000 && s.length % 2 === 0 && s.every((n) => isInt(n, 0, 1000)));
}

const pitKinds: PitKind[] = ["short", "long", "number", "yesno", "choice", "multi", "stars", "photo", "path"];
/** Refuses extra fields too: a screen could trip over one it did not expect. */
const onlyHas = (o: Record<string, unknown>, ...keys: string[]) => Object.keys(o).every((k) => keys.includes(k));
const validTeamNumbers = (x: unknown) => Array.isArray(x) && x.length <= 3 && x.every((n) => isInt(n, 1, 999999));

function validData(kind: Kind, d: unknown): boolean {
  if (!isObj(d)) return false;
  switch (kind) {
    case "config":
      return isInt(d.season, 2019, 2100) && d.season in seasons &&
        (d.event === null || (isStr(d.event, 24) && new RegExp(`^${EVENT}$`).test(d.event)));
    case "form":
      return Array.isArray(d.questions) && d.questions.length <= 40 &&
        new Set(d.questions.map((q) => isObj(q) && q.id)).size === d.questions.length &&
        d.questions.every((q) => isObj(q) && isStr(q.id, 40) && new RegExp(`^${SLUG}$`).test(q.id) &&
          isStr(q.title, 120) && pitKinds.includes(q.kind as PitKind) &&
          (q.options === undefined || (Array.isArray(q.options) && q.options.length <= 12 && q.options.every((o) => isStr(o, 80)))));
    case "entry":
      return Object.values(seasons).some((s) => validEntry(d, s));
    case "pit":
      return validPit(d.value);
    case "pick":
      return (d.order === null || (typeof d.order === "number" && Number.isFinite(d.order))) &&
        ["open", "avoid", "taken", "declined"].includes(d.status as string);
    case "plan":
      return isObj(d.slots) && Object.keys(d.slots).length <= 400 &&
        Object.values(d.slots).every((s) => Array.isArray(s) && s.length <= 4 && s.every((m) => m === null || isStr(m, 40)));
    case "now":
      return isStr(d.match, 40) && new RegExp(`^${SLUG}$`).test(d.match) && typeof d.running === "boolean" &&
        typeof d.elapsed === "number" && d.elapsed >= 0 && d.elapsed <= MATCH_SECONDS &&
        (d.score === undefined || (isObj(d.score) && isInt(d.score.red, 0, 999) && isInt(d.score.blue, 0, 999)));
    case "custom":
      return isStr(d.name, 80) &&
        Array.isArray(d.teams) && d.teams.length <= 200 &&
        d.teams.every((t) => isObj(t) && onlyHas(t, "number", "name") && isInt(t.number, 1, 999999) && isStr(t.name, 90)) &&
        Array.isArray(d.matches) && d.matches.length <= 400 &&
        d.matches.every((m) => isObj(m) && onlyHas(m, "id", "label", "level", "order", "played", "red", "blue") && isStr(m.id, 40) && new RegExp(`^${SLUG}$`).test(m.id) && isStr(m.label, 20) &&
          (m.level === "qual" || m.level === "playoff") && typeof m.order === "number" && m.played === false &&
          validTeamNumbers(m.red) && validTeamNumbers(m.blue));
  }
}

/** Why this change is not acceptable, or null if it is. Runs on the server for every change. */
export function rejectReason(c: unknown, me: Member): string | null {
  if (!isObj(c) || typeof c.kind !== "string" || !Object.hasOwn(idShapes, c.kind)) return "Unknown record type";
  const kind = c.kind as Kind;
  if (typeof c.id !== "string" || !idShapes[kind].test(c.id)) return "Bad record id";
  if (typeof c.at !== "number" || !Number.isFinite(c.at)) return "Bad timestamp";
  if (leadOnly.has(kind) && me.role !== "lead") return "Only leads can change this";
  if (kind === "entry" && me.role !== "lead" && c.id.split("/")[3] !== me.id) return "This belongs to another scout";
  if (c.del === true) return null;
  if (!validData(kind, c.data)) return "Invalid data";
  if (JSON.stringify(c.data).length > MAX_DOC_BYTES) return "Too large";
  return null;
}
