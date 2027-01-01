import { useState } from "react";
import { consensus } from "../../../shared/analytics.ts";
import { entryId, type Entry } from "../../../shared/model.ts";
import type { ScoutField } from "../../../shared/season.ts";
import type { Data } from "../data.ts";
import { deleteDoc, getDoc, putDoc } from "../store.ts";
import { ConfirmButton, fmt, go } from "../ui.tsx";

function Control({ f, value, set }: { f: ScoutField; value: number; set: (v: number) => void }) {
  const label = <div><div className="t" id={`l-${f.id}`}>{f.label}</div>{f.hint && <div className="h">{f.hint}</div>}</div>;
  if (f.kind === "toggle") {
    return <div className="ctl">{label}<button type="button" className="switch" aria-labelledby={`l-${f.id}`} aria-pressed={value === 1} onClick={() => set(value ? 0 : 1)}>{value ? "Yes" : "No"}</button></div>;
  }
  if (f.kind === "rating") {
    return <div className="ctl">{label}<div className="rate" role="group" aria-labelledby={`l-${f.id}`}>
      {Array.from({ length: f.max ?? 5 }, (_, i) => i + 1).map((n) => <button key={n} type="button" aria-pressed={value === n} onClick={() => set(value === n ? 0 : n)}>{n}</button>)}
    </div></div>;
  }
  return <div className="ctl">{label}<div className="step" role="group" aria-labelledby={`l-${f.id}`}>
    <button type="button" aria-label={`Remove one, ${f.label}`} disabled={value === 0} onClick={() => set(value - 1)}>−</button>
    <output>{value}</output>
    <button type="button" className="plus" aria-label={`Add one, ${f.label}`} disabled={value >= (f.max ?? 999)} onClick={() => set(value + 1)}>+</button>
  </div></div>;
}

export function ScoutPage({ d, matchId, team }: { d: Data; matchId: string; team: number }) {
  const match = d.event!.matches.find((m) => m.id === matchId);
  const id = entryId(d.code!, matchId, team, d.me);
  const saved = getDoc("entry", id);
  const entry: Entry = saved ?? { v: {} };
  // Local while typing, so a sync landing mid-sentence cannot move the cursor.
  const [note, setNote] = useState(entry.note ?? "");
  if (!match || ![...match.red, ...match.blue].includes(team)) return <p>That robot is not in this match. <a href="#/matches">See all matches</a></p>;
  const color = match.red.includes(team) ? "red" : "blue";
  const save = (patch: Partial<Entry>) => putDoc("entry", id, { ...(getDoc("entry", id) ?? { v: {} }), ...patch });
  const robot = consensus([{ match: matchId, team, scout: d.me, entry }], d.season).get(`${matchId}/${team}`)!;
  const titles = { auto: "Auto", teleop: "TeleOp", observe: "What you noticed" };
  return (
    <div className="scout">
      <div className="scouthead">
        <a className="btn slim" href={`#/match/${matchId}`}>Back</a>
        <span className="row"><span className="big">{match.label}</span><span className={`bot big ${color}`}>{team}</span></span>
        <span className="total" title="Points so far">{fmt(robot.total)}</span>
      </div>
      {(["auto", "teleop", "observe"] as const).map((phase) => (
        <section key={phase} className={`phase ${phase}`}>
          <h2>{titles[phase]}</h2>
          <div className="inputs">
            {d.season.fields.filter((f) => f.phase === phase).map((f) => (
              <Control key={f.id} f={f} value={entry.v[f.id] ?? 0} set={(v) => save({ v: { ...(getDoc("entry", id)?.v ?? {}), [f.id]: v } })} />
            ))}
          </div>
        </section>
      ))}
      <label className="field">Notes<textarea className="input" maxLength={1000} value={note} onChange={(e) => { setNote(e.target.value); save({ note: e.target.value }); }} /></label>
      <div className="row between">
        <span className="soft">{saved ? "Saved as you go." : "Nothing recorded yet."}</span>
        <span className="row">
          {saved && <ConfirmButton confirm="Delete for good?" onConfirm={() => { deleteDoc("entry", id); go(`/match/${matchId}`); }}>Delete entry</ConfirmButton>}
          {/* A robot that did nothing is still an observation, so Done records an untouched form. */}
          <button className="btn main" onClick={() => { if (!saved) save({}); go(`/match/${matchId}`); }}>Done</button>
        </span>
      </div>
    </div>
  );
}
