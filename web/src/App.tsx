import { useEffect } from "react";
import { useData, useEventRefresh } from "./data.ts";
import { Home } from "./pages/Home.tsx";
import { Live } from "./pages/Live.tsx";
import { LiveTest } from "./pages/LiveTest.tsx";
import { MatchPage, Matches } from "./pages/Matches.tsx";
import { Pits } from "./pages/Pits.tsx";
import { Picks } from "./pages/Picks.tsx";
import { ScoutPage } from "./pages/Scout.tsx";
import { Setup } from "./pages/Setup.tsx";
import { TeamPage, Teams } from "./pages/Teams.tsx";
import { doors, Launch, Welcome } from "./pages/Welcome.tsx";
import { GettingStarted } from "./Start.tsx";
import { SignedIn } from "./SignIn.tsx";
import { leaveDemo, setNotice, signUpWith, state, useStore } from "./store.ts";
import { go, Icon, Safety, usePath } from "./ui.tsx";

const tabs = [["", "Home", "home"], ["matches", "Matches", "matches"], ["teams", "Teams", "teams"], ["picks", "Picks", "picks"], ["setup", "Setup", "setup"]] as const;
const parent: Record<string, string> = { match: "matches", scout: "matches", live: "matches", team: "teams", pits: "teams" };

function SyncBadge() {
  const n = state.pending;
  const text = state.writing ? "Saving" : state.link === "offline" ? (n ? `Offline, ${n} saved here` : "Offline") : n ? `Sending ${n}` : state.link === "syncing" ? "Syncing" : "Synced";
  return <span className={`sync ${state.link === "offline" ? "offline" : state.link === "syncing" || n ? "syncing" : ""}`} role="status"><i />{text}</span>;
}

export function App() {
  useStore();
  const path = usePath();
  if (path[0] === "demo") return <OpenDemo />;
  if (path[0] === "signed-in") return <SignedIn key={path[1]} result={path[1] ?? "cancelled"} />;
  const door = doors[path[0] ?? ""];
  if (door || state.recoveryKey || (!state.session && signUpWith())) return <Welcome key={door} mode={door ?? "join"} code={door === "join" ? path[1] : undefined} />;
  if (!state.session) return <Launch />;
  return <Shell path={path} />;
}

/** #/demo, so the demo can be shared as a link. */
function OpenDemo() {
  useEffect(() => { import("./demo.ts").then((m) => { void m.openDemo(); go("/"); }, () => { setNotice("The demo did not load. Check your connection."); go("/"); }); }, []);
  return <main className="welcome"><p role="status">Opening the demo</p></main>;
}

function Shell({ path }: { path: string[] }) {
  const d = useData();
  useEventRefresh(d.season.year, d.code);
  const [page = "", a, b] = path;
  const active = parent[page] ?? page;
  return (
    <div className="shell">
      <nav className="nav" aria-label="Main">
        <span className="brand">Pitwall</span>
        {tabs.map(([to, label, icon]) => <a key={to} href={`#/${to}`} aria-current={active === to ? "page" : undefined}><Icon name={icon} />{label}</a>)}
      </nav>
      <header className="top"><b className="name">{d.event?.name ?? state.session!.workspace.name}</b><SyncBadge /></header>
      {state.signedOut && (
        <div className="banner"><span>You are signed out on this device.{state.pending ? ` ${state.pending} unsent changes are kept until you join again.` : ""}</span><a className="btn slim" href="#/join">Sign in again</a></div>
      )}
      {state.demo && <div className="banner"><span>Demo with made-up teams. Change anything you like: nothing is saved or shared.</span><button className="btn slim" onClick={() => { leaveDemo(); go("/"); }}>Leave the demo</button></div>}
      {state.notice && <div className="banner" role="alert"><span>{state.notice}</span><button className="btn slim" onClick={() => setNotice(null)}>OK</button></div>}
      {d.event?.stale && <div className="banner"><span>FTCScout is not answering, so scores and rankings may be behind.</span></div>}
      <main className="page"><Safety page={path.join("/")}>
        {page === "" ? <Home d={d} />
          : page === "setup" ? <Setup d={d} tab={a ?? "event"} />
          : page === "live" && a === "test" ? <LiveTest d={d} />
          : !d.event ? <NoEvent d={d} />
          : page === "matches" ? <Matches d={d} />
          : page === "match" ? <MatchPage d={d} id={a ?? ""} />
          : page === "scout" ? <ScoutPage key={`${a}/${b}`} d={d} matchId={a ?? ""} team={Number(b)} />
          : page === "live" ? <Live d={d} id={a} />
          : page === "pits" ? <Pits d={d} />
          : page === "teams" ? <Teams d={d} />
          : page === "team" ? <TeamPage key={a} d={d} team={Number(a)} />
          : page === "picks" ? <Picks d={d} />
          : <p>That page does not exist. <a href="#/">Go home</a></p>}
      </Safety></main>
    </div>
  );
}

export function NoEvent({ d }: { d: ReturnType<typeof useData> }) {
  return (
    <div className="stack">
    <GettingStarted d={d} />
    <section className="card stack">
      <h1>{d.code ? "Loading the event" : "No event yet"}</h1>
      {d.code ? <p>This device has not downloaded {d.code} yet. It needs a connection once; after that it works offline.</p>
        : d.isLead ? <><p>Choose the event you are scouting. Teams, matches and scores fill in from FTCScout.</p><div><a className="btn main" href="#/setup/event">Choose an event</a></div></>
        : <p>Your lead has not chosen the event yet. It will show up here when they do.</p>}
      <div><a className="btn" href="#/demo">See a filled-in demo</a></div>
    </section>
    </div>
  );
}
