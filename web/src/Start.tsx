import { useState } from "react";
import type { Data } from "./data.ts";
import { getDoc, listDocs, state } from "./store.ts";

const HIDE = "pitwall-start-hidden";

/** What a new team still has to do, in order. Goes away once it is all done. */
export function GettingStarted({ d }: { d: Data }) {
  const id = state.session!.workspace.id;
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDE) === id);
  if (state.demo || !d.isLead || hidden) return null;
  const steps = [
    ["Choose your event", "Teams, matches and scores then fill in by themselves.", "#/setup/event", Boolean(d.code)],
    ["Invite your team", "They type the team code and their name. No email.", "#/setup/people", state.session!.members.length > 1],
    ["Visit the pits", "Tap a team, ask the questions, take a photo.", "#/pits", Boolean(d.code) && listDocs("pit", `${d.code}/`).length > 0],
    ["Share out the matches", "One tap gives every scout a robot to watch. Needs the match schedule.", "#/setup/plan", Boolean(d.code && getDoc("plan", d.code))],
    ["Scout a match", "Pick a match and a robot, then tap what it does.", "#/matches", d.entries.length > 0],
  ] as const;
  const next = steps.findIndex((s) => !s[3]);
  if (next < 0) return null;
  return (
    <section className="card stack start">
      <div className="row between"><h2>Get started</h2><button className="btn slim" onClick={() => { localStorage.setItem(HIDE, id); setHidden(true); }}>Hide</button></div>
      <ol>{steps.map(([title, why, to, done], i) => <li key={title} className={done ? "done" : i === next ? "next" : ""}>
        <a href={to}><b>{title}</b>{done ? <span className="small">Done</span> : <span className="small soft">{why}</span>}</a></li>)}</ol>
      <p className="small soft">Want to see it filled in first? <a href="#/demo">Open the demo</a>. It does not touch your team.</p>
    </section>
  );
}

/** What to look at in the demo. */
export function Tour() {
  if (!state.demo) return null;
  const stops = [
    ["Watch the live field", "A match is on right now.", "#/live"], ["Look around the pits", "Two teams still need a visit. Try filling one in.", "#/pits"],
    ["Open a team", "Averages, notes, auto path and a 3D robot.", "#/team/90001"], ["Compare robots before a match", "Tap any match to see who should win.", "#/matches"],
    ["Rank your picks", "Drag teams into order for alliance selection.", "#/picks"], ["Check your scouts", "Finds entries that disagree with the referees.", "#/setup/check"],
  ] as const;
  return (
    <section className="card stack start"><h2>Things to try</h2>
      <ol>{stops.map(([title, why, to]) => <li key={title}><a href={to}><b>{title}</b><span className="small soft">{why}</span></a></li>)}</ol></section>
  );
}
