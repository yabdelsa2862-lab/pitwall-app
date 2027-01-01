import type { EventMatch } from "../../../shared/model.ts";
import { predict } from "../../../shared/analytics.ts";
import { NoEvent } from "../App.tsx";
import { GettingStarted, Tour } from "../Start.tsx";
import { seats } from "../../../shared/schedule.ts";
import { scoutedRobots, type Data } from "../data.ts";
import { getDoc } from "../store.ts";
import { fmt, matchTime, Odds, Side } from "../ui.tsx";

export function Home({ d }: { d: Data }) {
  const event = d.event;
  if (!event) return <NoEvent d={d} />;
  const next = event.matches.find((m) => !m.played && [...m.red, ...m.blue].includes(d.own));
  const plan = getDoc("plan", event.code);
  const mine = event.matches.flatMap((m) => {
    const slot = plan?.slots[m.id]?.indexOf(d.me) ?? -1;
    if (slot < 0) return [];
    const team = seats(m)[slot];
    return team && !d.entries.some((e) => e.match === m.id && e.team === team && e.scout === d.me) ? [{ m, team, color: slot < 2 ? "red" : "blue" }] : [];
  });
  const scouted = scoutedRobots(d);
  const played = event.matches.filter((m) => m.played);
  const robots = played.flatMap((m) => [...m.red, ...m.blue].map((t) => `${m.id}/${t}`));
  const covered = robots.filter((r) => scouted.has(r)).length;
  const top = [...d.stats.values()].filter((s) => s.rating !== null).sort((a, b) => b.rating! - a.rating!).slice(0, 6);
  const us = event.teams.find((t) => t.number === d.own);

  return (
    <div className="cols">
      <div className="stack">
        <Tour />
        <GettingStarted d={d} />
        {next ? <NextMatch d={d} m={next} />
          : <section className="card stack"><h1>{us ? "No matches left for us" : `${d.own} is not at this event`}</h1>
              <p className="soft">{us ? "New matches show up here as soon as they are posted." : "You can still scout it."}</p></section>}
        <section className="card stack">
          <h2>Your scouting</h2>
          {mine.length ? (
            <ul className="rows">
              {mine.slice(0, 5).map(({ m, team, color }) => (
                <li key={m.id}><a className="match" href={`#/scout/${m.id}/${team}`}>
                  <span className="lab">{m.label}</span><span className="row"><span className={`bot ${color}`}>{team}</span><span className="name">{d.stats.get(team)?.name}</span></span><span className="btn slim">Scout</span>
                </a></li>
              ))}
            </ul>
          ) : <p className="soft">{plan ? "Nothing on the plan for you right now." : d.isLead ? <>Nobody is assigned yet. <a href="#/setup/plan">Make a scouting plan</a></> : "Nothing is assigned to you. Pick any robot from Matches."}</p>}
        </section>
      </div>
      <div className="stack">
        <section className="card stack">
          <h2>Coverage</h2>
          <div className="meter" aria-hidden><i style={{ width: `${robots.length ? (100 * covered) / robots.length : 0}%` }} /></div>
          <p className="num">{covered} of {robots.length} robots scouted in the {played.length} matches played</p>
        </section>
        <section className="card stack">
          <div className="row between"><h2>Strongest robots</h2><a className="small" href="#/teams">All teams</a></div>
          {top.length ? <table><thead><tr><th>Team</th><th className="n">Rank</th><th className="n">Est. points</th></tr></thead><tbody>
            {top.map((s) => <tr key={s.team} className={s.team === d.own ? "own" : ""}><td className="name"><a href={`#/team/${s.team}`}>{s.team}</a> {s.name}</td><td className="n">{s.rank ?? "–"}</td><td className="n">{fmt(s.rating)}</td></tr>)}
          </tbody></table> : <p className="soft">Estimates start once matches are played or scouted.</p>}
        </section>
      </div>
    </div>
  );
}

function NextMatch({ d, m }: { d: Data; m: EventMatch }) {
  const p = predict(m, d.rating, d.noise);
  const ourColor = m.red.includes(d.own) ? "red" : "blue";
  const partner = m[ourColor].find((t) => t !== d.own);
  return (
    <section className="card stack">
      <div className="row between"><h1>Our next match: {m.label}</h1><time className="soft">{matchTime(m)}</time></div>
      <div className="row between"><Side teams={m.red} color="red" own={d.own} /><span className="soft">vs</span><Side teams={m.blue} color="blue" own={d.own} /></div>
      {p && <Odds p={p} />}
      <p>We are {ourColor}{partner ? <> with <a href={`#/team/${partner}`}>{partner} {d.stats.get(partner)?.name}</a></> : null}.</p>
      <div><a className="btn main" href={`#/match/${m.id}`}>Compare the robots</a></div>
    </section>
  );
}
