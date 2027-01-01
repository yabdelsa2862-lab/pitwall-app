import { RealtimeClient } from "@supabase/realtime-js";
import { useSyncExternalStore } from "react";
import {
  MAX_CHANGES, type Change, type Doc, type DocTypes, type EventData, type Kind, type Provider, type Session, type SyncResponse,
} from "../../shared/model.ts";
import { clearAll, readAll, write, type Write } from "./idb.ts";

/**
 * The device's copy is the one the screens read and write. Edits land in memory and IndexedDB
 * first, then wait in the outbox until the server has them, so scouting never waits on Wi-Fi.
 */
export type Link = "synced" | "syncing" | "offline";
type Local = Pick<Doc, "kind" | "id" | "data" | "at" | "del" | "by">;

let docs = new Map<string, Local>();
let outbox = new Map<string, Change>();
let events = new Map<string, EventData>();
let session: Session | null = null;
let cursor = 0;
let link: Link = "syncing";
let signedOut = false;
let notice: string | null = null;
/** Shown once after creating a team. Lives here so no re-render can lose it before it is written down. */
let recoveryKey: string | null = null;
let writing = 0;
let version = 0;
const listeners = new Set<() => void>();

/** The demo swaps in made-up records, held in memory. The real ones wait here, untouched. */
let real: { docs: typeof docs; outbox: typeof outbox; events: typeof events; session: Session | null; cursor: number; signedOut: boolean; stop: () => void } | null = null;

const keyOf = (kind: Kind, id: string) => `${kind}|${id}`;
function changed() { version++; for (const l of listeners) l(); }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Re-renders on every store change and returns a number that is handy as a memo key. */
export const useStore = () => useSyncExternalStore(subscribe, () => version);
export const state = {
  get session() { return session; }, get link() { return link; }, get pending() { return outbox.size; },
  /** True until the latest edits are safely on this device's disk. */
  get writing() { return writing > 0; },
  get signedOut() { return signedOut; }, get notice() { return notice; }, get recoveryKey() { return recoveryKey; },
  get demo() { return real !== null; },
};
export function dismissRecoveryKey() { recoveryKey = null; changed(); }
export function showRecoveryKey(key: string) { recoveryKey = key; changed(); }
export function setNotice(text: string | null) { notice = text; changed(); }

export function getDoc<K extends Kind>(kind: K, id: string): DocTypes[K] | undefined {
  const d = docs.get(keyOf(kind, id));
  return d && !d.del ? (d.data as DocTypes[K]) : undefined;
}
/** When a record was last changed, in this device's time as near as the server could tell. */
export const savedAt = (kind: Kind, id: string) => docs.get(keyOf(kind, id))?.at ?? 0;
export function listDocs<K extends Kind>(kind: K, prefix = ""): { id: string; data: DocTypes[K] }[] {
  const out: { id: string; data: DocTypes[K] }[] = [];
  const start = keyOf(kind, prefix);
  for (const [k, d] of docs) if (!d.del && k.startsWith(start)) out.push({ id: d.id, data: d.data as DocTypes[K] });
  return out;
}

export function putDocs(changes: { kind: Kind; id: string; data: unknown; del?: boolean }[]) {
  const writes: Write[] = [];
  for (const c of changes) {
    const key = keyOf(c.kind, c.id);
    // Strictly later than what we have, so two quick taps in one millisecond stay in order.
    const change: Change = { ...c, at: Math.max(Date.now(), (outbox.get(key)?.at ?? 0) + 1) };
    const local: Local = { ...change, by: session?.me.id ?? "" };
    docs.set(key, local);
    if (real) continue;
    outbox.set(key, change);
    writes.push({ table: "docs", key, value: local }, { table: "outbox", key, value: change });
  }
  if (real) return changed();
  writing++;
  write(writes)
    .catch(() => setNotice("This device is out of storage. Free some space, or your scouting may be lost."))
    .finally(() => { writing--; changed(); });
  changed();
  scheduleSync(1200);
}
export function putDoc<K extends Kind>(kind: K, id: string, data: DocTypes[K]) { putDocs([{ kind, id, data }]); }
export function deleteDoc(kind: Kind, id: string) { putDocs([{ kind, id, data: null, del: true }]); }

// ---------- Talking to the server ----------

export class ApiError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (real) throw new ApiError(0, "This is the demo, so that does nothing here.");
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method, signal: AbortSignal.timeout(20_000),
      headers: method === "GET" ? {} : { "content-type": "application/json" },
      ...(method === "GET" ? {} : { body: JSON.stringify(body ?? {}) }),
    });
  } catch { throw new ApiError(0, "No connection to the server."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? "The server had a problem.");
  return data as T;
}

let timer: ReturnType<typeof setTimeout> | undefined;
let due = Infinity;
let running = false;
let again = false;
let failures = 0;
/** Goes up when this device changes team, signs out or enters the demo, so an answer meant for before is dropped. */
let life = 0;

/** The soonest request wins, so steady tapping cannot keep pushing the next sync away. */
export function scheduleSync(delay = 0) {
  const at = Date.now() + delay;
  if (at >= due) return;
  clearTimeout(timer);
  due = at;
  timer = setTimeout(() => { due = Infinity; void sync(); }, delay);
}

async function sync() {
  if (!session || signedOut || real) return;
  if (running) { again = true; return; }
  running = true;
  if (link !== "offline") { link = "syncing"; changed(); }
  const mine = life;
  try {
    let more = true;
    while (more || again || outbox.size) {
      again = false;
      // Photos make some changes big, so a batch is limited by size as well as by count.
      const batch: [string, Change][] = [];
      let bytes = 0;
      for (const [key, c] of outbox) {
        const size = JSON.stringify(c).length;
        if (batch.length >= MAX_CHANGES || (batch.length && bytes + size > 1_000_000)) break;
        batch.push([key, c]);
        bytes += size;
      }
      const res = await api<SyncResponse>("POST", "/sync", { cursor, now: Date.now(), changes: batch.map(([, c]) => c) });
      if (mine !== life) return;
      await accept(res, batch);
      more = res.more;
    }
    failures = 0;
    link = "synced";
    listen();
  } catch (e) {
    if (mine !== life) return;
    if (e instanceof ApiError && e.status === 401) {
      signedOut = true;
      hangUp();
    } else {
      link = "offline";
      // The server answered and said no: waiting for better Wi-Fi will not fix that, so say why.
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) notice = e.message;
      scheduleSync(Math.min(30_000, 1500 * 2 ** failures++));
    }
  } finally {
    running = false;
    if (mine !== life) scheduleSync();
    changed();
  }
}

async function accept(res: SyncResponse, batch: [string, Change][]) {
  const writes: Write[] = [];
  for (const [key, sent] of batch) {
    // Keep it queued if it was edited again while the request was in the air.
    if (outbox.get(key) === sent) { outbox.delete(key); writes.push({ table: "outbox", key }); }
  }
  for (const r of res.rejected) {
    const key = keyOf(r.kind, r.id);
    if (!outbox.has(key)) { docs.delete(key); writes.push({ table: "docs", key }); }
    notice = `A change was not saved: ${r.reason}.`;
  }
  for (const d of res.docs) {
    const key = keyOf(d.kind, d.id);
    if (outbox.has(key)) continue;
    const local: Local = { kind: d.kind, id: d.id, data: d.data, at: d.at, by: d.by, ...(d.del ? { del: true } : {}) };
    docs.set(key, local);
    writes.push({ table: "docs", key, value: local });
  }
  cursor = res.cursor;
  session = res.session;
  writes.push({ table: "meta", key: "cursor", value: cursor }, { table: "meta", key: "session", value: session });
  await write(writes);
  changed();
}

// ---------- Hearing about teammates' changes ----------

let line: { client: RealtimeClient; id: string } | null = null;
let heard = 0;
let pull: ReturnType<typeof setTimeout> | undefined;

/** Many changes in a row become one fetch, at a slightly different moment on each phone. */
function onPoke(rev: unknown) {
  if (typeof rev === "number") heard = Math.max(heard, rev); else heard = Infinity;
  pull ??= setTimeout(() => {
    pull = undefined;
    const news = heard > cursor; // false when it was our own change coming back
    heard = 0;
    if (news) scheduleSync();
  }, 800 + Math.random() * 1200);
}

function hangUp() {
  void line?.client.disconnect();
  line = null;
  clearTimeout(pull);
  pull = undefined;
}

function listen() {
  const live = session?.live;
  const id = live ? `${live.url}|${live.topic}` : "";
  if ((line?.id ?? "") === id) return;
  hangUp();
  if (!live) return;
  const client = new RealtimeClient(`${live.url}/realtime/v1`, { params: { apikey: live.key } });
  line = { client, id };
  client.channel(live.topic).on("broadcast", { event: "poke" }, (m) => onPoke((m.payload as { rev?: unknown } | undefined)?.rev))
    .subscribe((status) => {
      if (line?.client !== client || status !== "SUBSCRIBED") return;
      // Anything could have happened while the line was down, or since the sync just before it first opened.
      onPoke(undefined);
    });
}

export async function boot() {
  const [d, o, m] = await Promise.all([readAll<Local>("docs"), readAll<Change>("outbox"), readAll<unknown>("meta")]);
  docs = d;
  outbox = o;
  session = (m.get("session") as Session | undefined) ?? null;
  cursor = (m.get("cursor") as number | undefined) ?? 0;
  for (const [k, v] of m) if (k.startsWith("event:")) events.set(k.slice(6), v as EventData);
  addEventListener("online", () => { failures = 0; scheduleSync(); });
  addEventListener("offline", () => { link = "offline"; changed(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) scheduleSync(); });
  setInterval(() => { if (!document.hidden) scheduleSync(); }, 60_000);
  // Without a notification service (local development), just look often.
  setInterval(() => { if (!document.hidden && session && !session.live && link === "synced") scheduleSync(); }, 1500);
  scheduleSync();
  void navigator.storage?.persist?.();
}

interface Entered { session: Session; recovery?: string }

export async function signIn(kind: "create" | "join" | "recover" | "login", body: object): Promise<"in" | "new"> {
  const { ticket, verifier } = signingUp ?? {};
  const res = await api<Entered | { signUp: SignUp }>("POST", `/${kind}`, { ...body, ticket, verifier });
  // Signed up in the iPhone app and not on a team yet.
  if ("signUp" in res) { signingUp = res.signUp; changed(); return "new"; }
  await enter(res);
  signingUp = null;
  return "in";
}

/** Proves on return that this device is the one that started the sign-in. */
const VERIFIER = "pitwall-verifier";
const base64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

export async function beginSignIn(provider: Provider, link: boolean): Promise<void> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const { url } = await api<{ url: string }>("POST", "/auth/start", { provider, link, challenge });
  localStorage.setItem(VERIFIER, verifier);
  location.assign(url);
}
/** An account that is not on a team yet, waiting for its owner to join or start one. */
interface SignUp { provider: Provider | "password"; ticket: string; verifier?: string }
let signingUp: SignUp | null = null;
export const signUpWith = () => signingUp;
export function cancelSignUp() { signingUp = null; changed(); }

export async function finishSignIn(code: string): Promise<"linked" | "in" | "new"> {
  const verifier = localStorage.getItem(VERIFIER) ?? "";
  localStorage.removeItem(VERIFIER);
  const res = await api<Entered & { linked?: true; signUp?: SignUp }>("POST", "/auth/finish", { code, verifier });
  if (res.signUp) { signingUp = { ...res.signUp, verifier }; changed(); return "new"; }
  if (res.linked) {
    session = res.session;
    await write([{ table: "meta", key: "session", value: session }]);
    changed();
    return "linked";
  }
  await enter(res);
  return "in";
}

async function enter(res: Entered): Promise<void> {
  const sameTeam = session?.workspace.id === res.session.workspace.id;
  // Signing back in to the same team keeps work that never made it to the server. Entries are filed
  // under their scout, so move them to the new identity or the server would refuse them.
  const kept = sameTeam ? [...outbox.values()] : [];
  const old = session?.me.id;
  await forget();
  recoveryKey = res.recovery ?? null;
  session = res.session;
  signedOut = false;
  link = "syncing";
  await write([{ table: "meta", key: "session", value: session }]);
  if (kept.length) {
    putDocs(kept.map((c) => ({ ...c, id: c.kind === "entry" && old ? c.id.replace(new RegExp(`/${old}$`), `/${res.session.me.id}`) : c.id })));
  }
  changed();
  scheduleSync();
}

export async function forget() {
  if (real) return leaveDemo();
  life++;
  hangUp();
  docs = new Map(); outbox = new Map(); events = new Map();
  session = null; cursor = 0; notice = null;
  await clearAll();
  changed();
}

// ---------- Event data ----------

export const cachedEvent = (season: number, code: string) => events.get(`${season}/${code}`);
export async function refreshEvent(season: number, code: string): Promise<void> {
  if (real) return;
  const data = await api<EventData>("GET", `/event/${season}/${encodeURIComponent(code)}`);
  if (real) return;
  events.set(`${season}/${code}`, data);
  await write([{ table: "meta", key: `event:${season}/${code}`, value: data }]);
  changed();
}

// ---------- Demo ----------

/** Remembered for this tab only, so a reload stays in the demo and a new visit starts with the real team. */
const DEMO = "pitwall-demo";
export const demoWanted = () => sessionStorage.getItem(DEMO) === "1";

export function startDemo(made: Session, stop: () => void) {
  if (real) return;
  life++;
  hangUp();
  real = { docs, outbox, events, session, cursor, signedOut, stop };
  docs = new Map(); outbox = new Map(); events = new Map();
  session = made; signedOut = false; notice = null; link = "synced";
  sessionStorage.setItem(DEMO, "1");
  changed();
}
export function putDemoEvent(e: EventData) { if (real) { events.set(`${e.season}/${e.code}`, e); changed(); } }
export function leaveDemo() {
  if (!real) return;
  life++;
  real.stop();
  ({ docs, outbox, events, session, cursor, signedOut } = real);
  real = null;
  notice = null; link = "syncing";
  sessionStorage.removeItem(DEMO);
  changed();
  scheduleSync();
}
