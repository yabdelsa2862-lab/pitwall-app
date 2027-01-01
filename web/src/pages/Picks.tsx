import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { pickId, type Pick, type PickStatus } from "../../../shared/model.ts";
import { fieldName } from "../../../shared/season.ts";
import type { Data } from "../data.ts";
import { putDoc } from "../store.ts";
import { fmt } from "../ui.tsx";

export const endOfList = (d: Data) => Math.max(0, ...[...d.picks.values()].map((p) => p.order ?? 0)) + 1;

export function Picks({ d }: { d: Data }) {
  const [by, setBy] = useState("rating");
  const [drag, setDrag] = useState<{ team: number; to: number; dy: number } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const start = useRef(0);
  const code = d.code!;
  const set = (team: number, patch: Partial<Pick>) => putDoc("pick", pickId(code, team), { order: null, status: "open", ...d.picks.get(team), ...patch });

  const ranked = [...d.picks].filter(([t, p]) => p.order !== null && d.stats.has(t)).sort((a, b) => a[1].order! - b[1].order! || a[0] - b[0]);
  const scored = d.season.fields.filter((f) => f.kind !== "toggle" && f.id !== "fouls");
  const value = (t: number) => { const s = d.stats.get(t)!; return by === "rating" ? s.rating : by === "auto" ? (s.opr?.auto ?? null) : s.scouted ? s.fields[by] ?? null : null; };
  const rest = [...d.stats.keys()].filter((t) => t !== d.own && d.picks.get(t)?.order == null).sort((a, b) => (value(b) ?? -1) - (value(a) ?? -1) || a - b);
  const nextUp = ranked.find(([, p]) => p.status === "open")?.[0];

  /** Each team stores a sortable number, so moving one team changes only that team's record. */
  function move(team: number, to: number) {
    const others = ranked.filter(([t]) => t !== team);
    const before = others[to - 1]?.[1].order, after = others[to]?.[1].order;
    set(team, { order: before == null ? (after ?? 1) - 1 : after == null ? before + 1 : (before + after) / 2 });
  }
  function target(e: PointerEvent, team: number) {
    const rows = [...list.current!.children].filter((el) => el.getAttribute("data-team") !== String(team));
    return rows.filter((el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2 < e.clientY; }).length;
  }
  function keys(e: KeyboardEvent, team: number, i: number) {
    const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : -1;
    if (to < 0 || to >= ranked.length) return;
    e.preventDefault();
    move(team, to);
  }

  return (
    <>
      <div className="row between"><h1>Pick list</h1>{nextUp && <p>Next to ask: <a href={`#/team/${nextUp}`}><b>{nextUp} {d.stats.get(nextUp)?.name}</b></a></p>}</div>
      <div className="cols">
        <section className="card stack">
          <h2>Our order</h2>
          {ranked.length ? <ol ref={list} className={d.isLead ? "" : "readonly"}>
            {ranked.map(([t, p], i) => (
              <li key={t} data-team={t} className={`pick${drag?.team === t ? " dragging" : ""}${p.status !== "open" ? " off" : ""}`} style={drag?.team === t ? { transform: `translateY(${drag.dy}px)` } : undefined}>
                {d.isLead ? <button className="grip" aria-label={`Move ${t}. Position ${i + 1} of ${ranked.length}. Use the up and down arrow keys.`} onKeyDown={(e) => keys(e, t, i)}
                  onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = e.clientY; setDrag({ team: t, to: i, dy: 0 }); }}
                  onPointerMove={(e) => { if (drag) setDrag({ team: t, to: target(e, t), dy: e.clientY - start.current }); }}
                  onPointerUp={() => { if (drag && drag.to !== i) move(t, drag.to); setDrag(null); }} onPointerCancel={() => setDrag(null)}>
                  <svg viewBox="0 0 24 24" width="22" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden><path d="M5 9h14M5 15h14" /></svg></button> : null}
                <span className="pos">{drag?.team === t ? drag.to + 1 : i + 1}</span>
                <span className="name"><a className="who" href={`#/team/${t}`}><b>{t}</b> {d.stats.get(t)?.name}</a><br /><span className="small soft num">{fmt(d.rating(t))} points, rank {d.stats.get(t)?.rank ?? "–"}</span></span>
                {d.isLead ? <select className="input" style={{ width: "auto" }} aria-label={`Status of ${t}`} value={p.status} onChange={(e) => e.target.value === "remove" ? set(t, { order: null, status: "open" }) : set(t, { status: e.target.value as PickStatus })}>
                  <option value="open">Available</option><option value="taken">Taken</option><option value="declined">Declined</option><option value="avoid">Avoid</option><option value="remove">Remove</option></select>
                  : <span className="small">{p.status === "open" ? "" : p.status}</span>}
              </li>
            ))}
          </ol> : <p className="soft">{d.isLead ? "Add teams from the list, then drag them into the order you would ask them." : "Your leads have not started a list yet."}</p>}
        </section>
        <section className="card stack">
          <div className="row between"><h2>Everyone else</h2>
            <select className="input" style={{ width: "auto" }} aria-label="Sort by" value={by} onChange={(e) => setBy(e.target.value)}>
              <option value="rating">Estimated points</option><option value="auto">Auto OPR</option>
              {scored.map((f) => <option key={f.id} value={f.id}>{fieldName(f)}</option>)}
            </select></div>
          <table><tbody>{rest.map((t) => <tr key={t}><td className="name"><a href={`#/team/${t}`}>{t}</a> {d.stats.get(t)?.name}</td><td className="n">{fmt(value(t), by === "rating" || by === "auto" ? 0 : 1)}</td>
            {d.isLead && <td className="n"><button className="btn slim" aria-label={`Add ${t} to the pick list`} onClick={() => set(t, { order: endOfList(d) })}>Add</button></td>}</tr>)}</tbody></table>
        </section>
      </div>
    </>
  );
}
