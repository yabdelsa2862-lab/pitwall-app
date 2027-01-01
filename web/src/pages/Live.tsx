import { useEffect, useRef, useState } from "react";
import { predict } from "../../../shared/analytics.ts";
import { elapsedNow, MATCH_SECONDS, phaseAt, stillCurrent, type Now } from "../../../shared/clock.ts";
import { decodeMesh } from "../../../shared/mesh.ts";
import { MODEL_QUESTION, pitId, type EventMatch } from "../../../shared/model.ts";
import type { Data } from "../data.ts";
import { getDoc, refreshEvent, savedAt } from "../store.ts";
import { Follow } from "../stream/Follow.tsx";
import type { FieldRobot, fieldView } from "../three/view.ts";
import { matchTime, Odds, Side } from "../ui.tsx";
import { pathOf } from "./Pit.tsx";

export function robotOf(d: Data, team: number): Omit<FieldRobot, "color"> {
  const answer = (id: string) => getDoc("pit", pitId(d.code!, team, id))?.value;
  const drivetrain = answer("drivetrain"), roles = answer("roles");
  return {
    team, path: pathOf(d, team), mesh: decodeMesh(answer(MODEL_QUESTION)),
    drivetrain: typeof drivetrain === "string" ? drivetrain : undefined,
    launches: Array.isArray(roles) && (roles as unknown[]).includes("Launch into hive"),
  };
}

/** The match that is on, or up next: the first one without a result. */
export const currentMatch = (matches: EventMatch[]) => matches.find((m) => !m.played) ?? matches.at(-1);

export function Live({ d, id }: { d: Data; id?: string }) {
  const matches = d.event!.matches;
  const doc = d.code ? getDoc("now", d.code) : undefined, at0 = d.code ? savedAt("now", d.code) : 0;
  const now = doc && stillCurrent(doc, at0, Date.now()) && matches.some((x) => x.id === doc.match) ? doc : null;
  const m = matches.find((x) => x.id === (id ?? now?.match)) ?? (id ? undefined : currentMatch(matches));
  const here = now && now.match === m?.id ? now : null;
  const elapsed = () => (here ? elapsedNow(here, at0, Date.now()) : 0);
  // While this page is open, ask for results more often than usual.
  useEffect(() => {
    if (d.event!.finished || !d.code || d.code.startsWith("X-")) return;
    const t = setInterval(() => { if (!document.hidden) refreshEvent(d.season.year, d.code!).catch(() => {}); }, 45_000);
    return () => clearInterval(t);
  }, [d.code, d.season.year, d.event!.finished]);
  if (!m) return <><h1>Live field</h1><p className="soft">{id ? "This match is not on the schedule." : "The schedule is not out yet."} <a href="#/matches">See matches</a></p><p><a className="btn" href="#/live/test">Try a test match</a></p></>;
  const at = matches.indexOf(m), before = matches[at - 1], after = matches[at + 1];
  const last = !id && !m.played ? matches.filter((x) => x.score).at(-1) : undefined;
  const soon = Boolean(m.time && new Date(m.time).getTime() > Date.now());
  const p = m.score ? null : predict(m, d.rating, d.noise);
  const robots: FieldRobot[] = [...m.red.map((t) => ({ ...robotOf(d, t), color: "red" as const })), ...m.blue.map((t) => ({ ...robotOf(d, t), color: "blue" as const }))];
  const drawn = robots.filter((r) => r.path);
  return (
    <>
      <div className="row between">
        <div><h1>{m.label}{!id && !m.played && !here ? <span className="soft"> {soon ? "up next" : "up now"}</span> : null}</h1><p className="soft">{here ? "Live" : m.played ? "Played" : matchTime(m)}</p></div>
        <div className="row">
          {before && <a className="btn slim" href={`#/live/${before.id}`}>← {before.label}</a>}
          {after && <a className="btn slim" href={`#/live/${after.id}`}>{after.label} →</a>}
          {id && <a className="btn slim" href="#/live">Now</a>}
        </div>
      </div>
      {here && <LiveClock now={here} elapsed={elapsed} />}
      <Field robots={robots} elapsed={here?.running ? elapsed : null} sync={`${at0}`} />
      <Follow d={d} match={m.id} />
      <div className="cols">
        <section className="card stack">
          <div className="row between"><Side teams={m.red} color="red" own={d.own} /><span className="soft">vs</span><Side teams={m.blue} color="blue" own={d.own} /></div>
          {m.score ? <p className="livescore num"><span className="r">{m.score.red.totalPoints}</span><span className="b">{m.score.blue.totalPoints}</span></p> : p ? <Odds p={p} /> : <p className="soft">No prediction until every robot here has played or been scouted.</p>}
          <div><a className="btn slim" href={`#/match/${m.id}`}>Match details and scouting</a></div>
          {last && <p className="soft">Last result, {last.label}: red {last.score!.red.totalPoints}, blue {last.score!.blue.totalPoints}</p>}
        </section>
        <section className="card stack">
          <h2>What this shows</h2>
          <p>{drawn.length ? `The auto path your scouts drew for ${drawn.map((r) => r.team).join(", ")}, at a made-up speed.` : "Nobody has drawn an auto path for these robots yet. Draw one in their pit form and it plays here."}</p>
          <p className="small soft">FTC does not publish where robots are during a match, so this is not live movement. Robots without a drawn path stand at an example starting spot. The clock and live score come from the event stream or a teammate at the field, so they lag as much as the video does. The final score appears once FTC posts it.</p>
          <div><a className="btn slim" href="#/live/test">Try a test match</a></div>
        </section>
      </div>
    </>
  );
}

/** The match clock and score. Ticks by itself between the moments it is told something new. */
export function LiveClock({ now, elapsed }: { now: Now | null; elapsed: () => number }) {
  const [, tick] = useState(0);
  useEffect(() => { if (!now?.running) return; const t = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(t); }, [now?.running]);
  const t = now ? elapsed() : 0, p = phaseAt(t), left = Math.ceil(p.left);
  return (
    <section className="clock num" aria-label="Match clock">
      <span className="r" aria-label="Red score">{now?.score?.red ?? "–"}</span>
      <span className="t"><b role="timer">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</b><i>{now && !now.running && t > 0 && t < MATCH_SECONDS ? "Paused" : p.name}</i></span>
      <span className="b" aria-label="Blue score">{now?.score?.blue ?? "–"}</span>
    </section>
  );
}

/** `elapsed` makes the robots keep step with a match; `sync` changes when that match clock was corrected. */
export function Field({ robots, elapsed = null, sync = "" }: { robots: FieldRobot[]; elapsed?: (() => number) | null; sync?: string }) {
  const seconds = useRef(elapsed);
  seconds.current = elapsed;
  const following = elapsed !== null;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<ReturnType<typeof fieldView> | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    let gone = false, made: ReturnType<typeof fieldView> | undefined;
    import("../three/view.ts").then(({ fieldView }) => { if (!gone) setView((made = fieldView(canvas.current!))); }).catch(() => setFailed(true));
    return () => { gone = true; made?.dispose(); };
  }, []);
  // Only rebuild when what is on the field really changed, not on every sync.
  const key = JSON.stringify(robots.map((r) => [r.team, r.color, r.drivetrain, r.launches, r.path, r.mesh && [r.mesh.positions.length, r.mesh.positions[0], r.mesh.positions[1], r.mesh.positions[2]]]));
  useEffect(() => { view?.set(robots); setPlaying(false); }, [view, key]);
  useEffect(() => {
    if (!view || !following) return;
    setPlaying(false);
    view.follow(() => seconds.current?.() ?? MATCH_SECONDS);
    return () => view.follow(null);
  }, [view, key, following, sync]);
  if (failed) return <section className="card"><p>This device cannot show 3D. Everything else on this page still works.</p></section>;
  return (
    <section className="field3d">
      <canvas ref={canvas} role="img" aria-label={`3D field with ${robots.map((r) => `${r.color} ${r.team}`).join(", ")}`} data-ready={view ? "yes" : "no"} />
      <div className="row">
        <button className="btn main slim" disabled={!view || playing || following || !robots.some((r) => r.path)} onClick={() => { setPlaying(true); view!.play(() => setPlaying(false)); }}>{playing ? "Playing" : "Play auto paths"}</button>
        {(["audience", "above", "red", "blue"] as const).map((v) => <button key={v} className="btn slim" disabled={!view} onClick={() => view!.look(v)}>{v === "above" ? "From above" : v === "audience" ? "Audience" : v === "red" ? "Red side" : "Blue side"}</button>)}
      </div>
    </section>
  );
}
