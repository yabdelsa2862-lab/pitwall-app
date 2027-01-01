import { useState } from "react";
import type { TeamStats } from "../../../shared/analytics.ts";
import { pickId, pitId } from "../../../shared/model.ts";
import { fieldName } from "../../../shared/season.ts";
import { memberName, type Data } from "../data.ts";
import { getDoc, putDoc } from "../store.ts";
import { fmt, go, MatchBars } from "../ui.tsx";
import { RobotModel } from "./Pits.tsx";
import { photoOf, PitFormView, pitText } from "./Pit.tsx";
import { endOfList } from "./Picks.tsx";

type Col = { id: string; label: string; get: (s: TeamStats) => number | null | undefined; low?: boolean };

export function Teams({ d }: { d: Data }) {
  const cols: Col[] = [
    { id: "rank", label: "Rank", get: (s) => s.rank, low: true },
    { id: "rating", label: "Est. points", get: (s) => s.rating },
    { id: "mean", label: "Scouted avg", get: (s) => s.mean },
    { id: "best", label: "Best", get: (s) => (s.scouted ? s.best : null) },
    { id: "spread", label: "Varies by", get: (s) => (s.scouted > 1 ? s.spread : null), low: true },
    { id: "opr", label: "OPR", get: (s) => s.opr?.total },
    { id: "n", label: "Scouted", get: (s) => s.scouted },
  ];
  const [sort, setSort] = useState({ id: "rating", flip: false });
  const [find, setFind] = useState("");
  const col = cols.find((c) => c.id === sort.id)!;
  const q = find.toLowerCase();
  const rows = [...d.stats.values()].filter((s) => !q || String(s.team).startsWith(q) || s.name.toLowerCase().includes(q)).sort((a, b) => {
    const x = col.get(a), y = col.get(b);
    // Unknown always goes last, whichever way the column is sorted.
    if (x == null || y == null) return x == null && y == null ? a.team - b.team : x == null ? 1 : -1;
    return (x - y) * (col.low ? 1 : -1) * (sort.flip ? -1 : 1) || a.team - b.team;
  });
  return (
    <>
      <div className="row between"><div className="row"><h1>Teams</h1><a className="btn slim" href="#/pits">Pits</a></div><input className="input" style={{ maxWidth: 220 }} placeholder="Number or name" aria-label="Find a team" value={find} onChange={(e) => setFind(e.target.value)} /></div>
      <section className="card"><div className="scroll"><table>
        <thead><tr><th>Team</th>{cols.map((c) => <th key={c.id} className="n" aria-sort={sort.id !== c.id ? undefined : (c.low === true) !== sort.flip ? "ascending" : "descending"}>
          <button onClick={() => setSort({ id: c.id, flip: sort.id === c.id && !sort.flip })}>{c.label}{sort.id === c.id ? ((c.low === true) !== sort.flip ? " ↑" : " ↓") : ""}</button></th>)}</tr></thead>
        <tbody>{rows.map((s) => <tr key={s.team} className={`link ${s.team === d.own ? "own" : ""}`} onClick={() => go(`/team/${s.team}`)}>
          <td className="name"><a href={`#/team/${s.team}`}>{s.team}</a> {s.name}</td>{cols.map((c) => <td key={c.id} className="n">{fmt(c.get(s))}</td>)}</tr>)}</tbody>
      </table></div></section>
      <p className="small soft">Estimated points mixes our scouting with official scores and leans on our scouting more as it adds up. OPR is each robot's share of its alliance scores.</p>
    </>
  );
}

export function TeamPage({ d, team }: { d: Data; team: number }) {
  const s = d.stats.get(team);
  const info = d.event!.teams.find((t) => t.number === team);
  if (!s || !info) return <p>Team {team} is not at this event. <a href="#/teams">See all teams</a></p>;
  const pick = d.picks.get(team);
  const seen = s.byMatch.filter((m) => !m.robot.noShow);
  const notes = d.entries.filter((e) => e.team === team && e.entry.note?.trim());
  const label = (id: string) => d.event!.matches.find((m) => m.id === id)?.label ?? id;
  const photo = photoOf(d, team);
  const counted = d.season.fields.filter((f) => f.phase !== "observe");
  const answered = d.form.questions.filter((q) => pitText(getDoc("pit", pitId(d.code!, team, q.id))?.value)).length;
  return (
    <>
      <div><a className="back" href="#/teams">← Teams</a></div>
      <div className="row between">
        <div><h1>{team} {s.name}</h1><p className="soft">{[info.place, info.wins !== undefined && `${info.wins}-${info.losses}-${info.ties}`, `${answered} of ${d.form.questions.length} pit questions answered`].filter(Boolean).join(" · ")}</p></div>
        {d.isLead && team !== d.own && (pick?.order != null ? <a className="btn slim" href="#/picks">On the pick list</a>
          : <button className="btn slim" onClick={() => putDoc("pick", pickId(d.code!, team), { order: endOfList(d), status: "open" })}>Add to pick list</button>)}
      </div>
      <dl className="figures" style={{ margin: 0 }}>
        {([["Rank", fmt(s.rank)], ["Est. points", fmt(s.rating)], ["Scouted avg", fmt(s.mean, 1)], ["Best", s.scouted ? fmt(s.best) : "–"], ["Auto OPR", fmt(s.opr?.auto)], ["TeleOp OPR", fmt(s.opr?.teleop)], ["Broke down", s.scouted ? `${s.broke} of ${s.scouted}` : "–"]] as const)
          .map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <div className="cols">
        <div className="stack">
          <section className="card stack">
            <h2>Points by match</h2>
            {seen.length ? <>
              <MatchBars average={s.mean ?? 0} bars={seen.map(({ match, robot }) => ({ label: match.label, auto: robot.auto, teleop: robot.teleop, note: robot.values.broke ? "Broke down" : undefined }))} />
              <div className="scroll"><table><thead><tr><th>Match</th>{counted.map((f) => <th className="n" key={f.id}>{fieldName(f)}</th>)}<th className="n">Points</th></tr></thead>
                <tbody>{seen.map(({ match, robot }) => <tr key={match.id}><td><a href={`#/match/${match.id}`}>{match.label}</a></td>{counted.map((f) => <td className="n" key={f.id}>{f.kind === "toggle" ? (robot.values[f.id] ? "Yes" : "No") : fmt(robot.values[f.id], robot.scouts > 1 ? 1 : 0)}</td>)}<td className="n">{fmt(robot.total)}</td></tr>)}</tbody></table></div>
            </> : <p className="soft">Nobody has scouted them yet. Open one of their matches to start.</p>}
          </section>
          <section className="card stack"><h2>Scout notes</h2>{notes.length ? <ul className="stack">{notes.map((n) => <li key={`${n.match}${n.scout}`}><b>{label(n.match)}</b> {n.entry.note} <span className="small soft">{memberName(n.scout)}</span></li>)}</ul> : <p className="soft">No notes yet.</p>}</section>
        </div>
        <div className="stack">{photo && <img className="photo" src={photo} alt={`Robot of team ${team}`} />}<PitFormView d={d} team={team} /><RobotModel d={d} team={team} /></div>
      </div>
    </>
  );
}
