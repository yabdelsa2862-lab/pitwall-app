import { useState } from "react";
import { predict } from "../../../shared/analytics.ts";
import { pitId, type EventMatch } from "../../../shared/model.ts";
import { seats } from "../../../shared/schedule.ts";
import { fieldName } from "../../../shared/season.ts";
import { scoutedRobots, type Data } from "../data.ts";
import { getDoc } from "../store.ts";
import { fmt, matchTime, Odds, Side } from "../ui.tsx";
import { pitText } from "./Pit.tsx";

function Row({ d, m, scouted }: { d: Data; m: EventMatch; scouted: Set<string> }) {
  const has = (t: number) => scouted.has(`${m.id}/${t}`);
  const red = m.score?.red.totalPoints, blue = m.score?.blue.totalPoints;
  const p = m.score ? null : predict(m, d.rating, d.noise);
  return (
    <a className="match" href={`#/match/${m.id}`}>
      <span><span className="lab">{m.label}</span><br /><time>{matchTime(m)}</time></span>
      <span className="sides"><Side teams={m.red} color="red" own={d.own} scouted={has} /><Side teams={m.blue} color="blue" own={d.own} scouted={has} /></span>
      <span className="result">
        {m.score ? <><span className={`score ${red! < blue! ? "lost" : ""}`}>{red}</span><span className={`score ${blue! < red! ? "lost" : ""}`}>{blue}</span></>
          : p && <span className="small soft">{p.redWin >= 0.5 ? "Red" : "Blue"} {Math.round(Math.max(p.redWin, 1 - p.redWin) * 100)}%</span>}
      </span>
    </a>
  );
}

export function Matches({ d }: { d: Data }) {
  const [show, setShow] = useState<"all" | "ours" | "todo">("all");
  const [find, setFind] = useState("");
  const scouted = scoutedRobots(d);
  const matches = d.event!.matches.filter((m) => {
    const teams = [...m.red, ...m.blue];
    return (show === "all" || (show === "ours" ? teams.includes(d.own) : teams.some((t) => !scouted.has(`${m.id}/${t}`)))) &&
      (!find || teams.some((t) => String(t).startsWith(find)));
  });
  const nextUp = matches.findIndex((m) => !m.played);
  const groups: [string, EventMatch[]][] = nextUp < 0 ? [["Played", matches]] : [["Coming up", matches.slice(nextUp)], ["Played", matches.slice(0, nextUp).reverse()]];
  return (
    <>
      <div className="row between">
        <div className="row"><h1>Matches</h1><a className="btn slim" href="#/live">Live field</a></div>
        <input className="input" style={{ maxWidth: 170 }} inputMode="numeric" placeholder="Team number" aria-label="Filter by team number" value={find} onChange={(e) => setFind(e.target.value.trim())} />
      </div>
      <div className="tabs" role="tablist">
        {([["all", "All"], ["ours", "Ours"], ["todo", "Needs scouting"]] as const).map(([k, label]) => <button key={k} role="tab" aria-selected={show === k} onClick={() => setShow(k)}>{label}</button>)}
      </div>
      {groups.filter(([, list]) => list.length).map(([title, list]) => (
        <section className="card" key={title}><h2>{title}</h2><ul className="rows">{list.map((m) => <li key={m.id}><Row d={d} m={m} scouted={scouted} /></li>)}</ul></section>
      ))}
      {!matches.length && <p className="soft">{d.event!.matches.length ? "No matches fit that filter." : "The schedule is not out yet. It shows up here on its own once it is posted."}</p>}
    </>
  );
}

export function MatchPage({ d, id }: { d: Data; id: string }) {
  const m = d.event!.matches.find((x) => x.id === id);
  if (!m) return <p>This match is not on the schedule. <a href="#/matches">See all matches</a></p>;
  const teams = [...m.red.map((t) => [t, "red"] as const), ...m.blue.map((t) => [t, "blue"] as const)];
  const p = predict(m, d.rating, d.noise);
  const plan = getDoc("plan", d.code!);
  const names = d.form.questions.filter((q) => q.kind !== "photo" && q.kind !== "path");
  const fields = d.season.fields.filter((f) => f.phase !== "observe" || f.kind === "rating");
  return (
    <>
      <div><a className="back" href="#/matches">← Matches</a></div>
      <div className="row between"><h1>{m.label}</h1><div className="row"><span className="soft">{matchTime(m)}</span><a className="btn slim" href={`#/live/${m.id}`}>See it in 3D</a></div></div>
      <div className="cols">
        <section className="card stack">
          <h2>Scout a robot</h2>
          <ul className="rows">
            {teams.map(([t, color]) => {
              const by = d.entries.filter((e) => e.match === m.id && e.team === t);
              const mine = by.some((e) => e.scout === d.me);
              return <li key={t} className="match" style={{ gridTemplateColumns: "auto minmax(0,1fr) auto" }}>
                <a className={`bot ${color}${t === d.own ? " own" : ""}`} href={`#/team/${t}`}>{t}</a>
                <span className="name">{d.stats.get(t)?.name}{plan?.slots[m.id]?.[seats(m).indexOf(t)] === d.me && <b> (yours)</b>}<br /><span className="small soft">{by.length ? `Scouted ${by.length === 1 ? "once" : `${by.length} times`}` : "Not scouted"}</span></span>
                <a className={`btn slim ${mine ? "" : "main"}`} href={`#/scout/${m.id}/${t}`}>{mine ? "Edit" : "Scout"}</a>
              </li>;
            })}
          </ul>
        </section>
        <section className="card stack">
          {m.score ? <><h2>Final score</h2>
            <div className="scroll"><table><thead><tr><th /><th className="n">Red</th><th className="n">Blue</th></tr></thead><tbody>
              {([["Auto", "autoPoints"], ["TeleOp", "dcPoints"], ["Hive tips", "tips"], ["From penalties", "penaltyPointsByOpp"], ["Total", "totalPoints"]] as const).map(([label, k]) =>
                <tr key={k}><td>{label}</td><td className="n">{m.score!.red[k]}</td><td className="n">{m.score!.blue[k]}</td></tr>)}
              <tr><td>Bonus RP</td>{(["red", "blue"] as const).map((c) => <td className="n" key={c}>{d.season.bonusRp.filter((b) => b.earned(m.score![c])).map((b) => b.label).join(", ") || "None"}</td>)}</tr>
            </tbody></table></div></>
            : p ? <><h2>Prediction</h2><Odds p={p} /><p className="small soft">Based on each robot's estimated points. Treat anything near 50% as a coin flip.</p></>
            : <p className="soft">There is no prediction until every robot here has played or been scouted.</p>}
        </section>
      </div>
      <section className="card stack">
        <h2>Side by side</h2>
        <div className="scroll"><table>
          <thead><tr><th>Average per match</th>{teams.map(([t, c]) => <th key={t} className="n"><a className={`bot ${c}`} href={`#/team/${t}`}>{t}</a></th>)}</tr></thead>
          <tbody>
            <tr className="own"><td>Estimated points</td>{teams.map(([t]) => <td key={t} className="n">{fmt(d.rating(t))}</td>)}</tr>
            <tr><td>Times scouted</td>{teams.map(([t]) => <td key={t} className="n">{d.stats.get(t)?.scouted ?? 0}</td>)}</tr>
            {fields.map((f) => <tr key={f.id}><td>{fieldName(f)}</td>
              {teams.map(([t]) => { const s = d.stats.get(t); const v = s?.fields[f.id] ?? 0; return <td key={t} className="n">{!s?.scouted || (f.kind === "rating" && !v) ? "–" : f.kind === "toggle" ? `${Math.round(v * 100)}%` : fmt(v, 1)}</td>; })}</tr>)}
            {names.map((q) => {
              const answers = teams.map(([t]) => pitText(getDoc("pit", pitId(d.code!, t, q.id))?.value));
              return answers.some(Boolean) && <tr key={q.id}><td>{q.title}</td>{answers.map((a, i) => <td key={i} className="n">{a || "–"}</td>)}</tr>;
            })}
          </tbody>
        </table></div>
      </section>
    </>
  );
}
