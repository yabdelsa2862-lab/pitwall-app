import { useState, type FormEvent } from "react";
import { verify } from "../../../shared/analytics.ts";
import type { CustomEvent, EventMatch, EventTeam, PitKind, PitQuestion } from "../../../shared/model.ts";
import { makePlan, seats } from "../../../shared/schedule.ts";
import { memberName, type Data } from "../data.ts";
import { exportCsv, exportJson } from "../export.ts";
import { shareLink } from "../platform.ts";
import { AccountFields, providerNames, ProviderButton } from "../SignIn.tsx";
import { api, ApiError, forget, getDoc, listDocs, putDoc, refreshEvent, scheduleSync, setNotice, showRecoveryKey, state } from "../store.ts";
import { getTheme, setTheme, type Theme } from "../theme.ts";
import { ConfirmButton, fmt, go } from "../ui.tsx";

const attempt = (job: Promise<unknown>) => void job.catch((e: Error) => setNotice(e.message));

export function Setup({ d, tab }: { d: Data; tab: string }) {
  const tabs = [["event", "Event"], ["plan", "Scouting plan"], ["form", "Pit form"], ["check", "Data check"], ["people", "People"], ["device", "This device"]] as const;
  return (
    <>
      <h1>Setup</h1>
      <nav className="tabs" aria-label="Setup">{tabs.map(([id, label]) => <a key={id} href={`#/setup/${id}`} aria-current={tab === id ? "page" : undefined}
        ref={tab === id ? (el) => el?.scrollIntoView({ block: "nearest", inline: "center" }) : undefined}>{label}</a>)}</nav>
      {tab === "event" ? <EventTab d={d} /> : tab === "plan" ? <PlanTab d={d} /> : tab === "form" ? <FormTab d={d} /> : tab === "check" ? <CheckTab d={d} /> : tab === "people" ? <PeopleTab d={d} /> : <DeviceTab />}
    </>
  );
}

const NeedEvent = () => <p className="soft">Choose an event first.</p>;

interface Found { code: string; name: string; start: string; type: string; place: string }
function EventTab({ d }: { d: Data }) {
  const [found, setFound] = useState<Found[] | null>(null);
  const [busy, setBusy] = useState(false);
  const customs = listDocs("custom");
  const choose = (code: string) => {
    putDoc("config", "main", { season: d.season.year, event: code });
    if (!code.startsWith("X-")) attempt(refreshEvent(d.season.year, code));
  };
  async function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q"));
    setBusy(true);
    try { setFound(await api<Found[]>("GET", `/events?season=${d.season.year}&q=${encodeURIComponent(q)}`)); } catch (err) { setNotice((err as Error).message); }
    setBusy(false);
  }
  return (
    <div className="cols">
      <section className="card stack">
        <h2>{d.event ? d.event.name : "Choose an event"}</h2>
        {d.event && <p className="soft">{d.season.name}, {d.event.code}. {d.event.teams.length} teams, {d.event.matches.length} matches. Updated {new Date(d.event.fetchedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.</p>}
        {d.isLead ? <>
          <form className="row" onSubmit={(e) => void search(e)}><input className="input" style={{ flex: 1 }} name="q" placeholder="City, name or event code" aria-label="Find an event" required /><button className="btn main" disabled={busy}>Search</button></form>
          <p className="small soft">Switching events keeps everything you scouted at the last one. Switch back any time.</p>
          {found && (found.length ? <ul className="rows">{found.map((f) => <li key={f.code} className="match" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}><span><b>{f.name}</b><br /><span className="small soft">{f.start} · {f.place} · {f.code}</span></span>
            <button className="btn slim" disabled={f.code === d.code} onClick={() => choose(f.code)}>{f.code === d.code ? "Current" : "Use"}</button></li>)}</ul> : <p>No {d.season.name} events match that.</p>)}
        </> : <p className="soft">Only leads can change the event.</p>}
      </section>
      {d.isLead && <section className="card stack">
        <h2>Scrimmages</h2>
        <p className="soft">For practice events that FTCScout does not list. You type in the teams and matches.</p>
        {customs.map((c) => <div key={c.id} className="row between"><b>{c.data.name}</b><button className="btn slim" disabled={c.id === d.code} onClick={() => choose(c.id)}>{c.id === d.code ? "Current" : "Use"}</button></div>)}
        <CustomEditor key={d.code} id={d.code?.startsWith("X-") ? d.code : null} choose={choose} />
      </section>}
    </div>
  );
}

function CustomEditor({ id, choose }: { id: string | null; choose: (code: string) => void }) {
  const current = id ? getDoc("custom", id) : undefined;
  const [error, setError] = useState("");
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const lines = (k: string) => String(f.get(k)).split("\n").map((l) => l.trim()).filter(Boolean);
    const teams: EventTeam[] = [];
    for (const l of lines("teams")) {
      const m = /^(\d{1,6})\s*,?\s*(.*)$/.exec(l);
      if (!m || Number(m[1]) < 1) return setError(`"${l}" needs to start with a team number.`);
      if (!teams.some((t) => t.number === Number(m[1]))) teams.push({ number: Number(m[1]), name: (m[2] || `Team ${m[1]}`).slice(0, 90) });
    }
    const matches: EventMatch[] = [];
    for (const [i, l] of lines("matches").entries()) {
      const n = l.split(/[^\d]+/).filter(Boolean).map(Number);
      if (n.length !== 4 || new Set(n).size !== 4) return setError(`Match ${i + 1} needs four different team numbers.`);
      const stranger = n.find((x) => !teams.some((t) => t.number === x));
      if (stranger !== undefined) return setError(`Match ${i + 1} has team ${stranger}, which is not in the team list.`);
      matches.push({ id: `q${i + 1}`, label: `Q${i + 1}`, level: "qual", order: i + 1, played: false, red: n.slice(0, 2), blue: n.slice(2) });
    }
    setError("");
    const data: CustomEvent = { name: String(f.get("name")).trim(), teams, matches };
    const code = id ?? `X-${Date.now().toString(36).toUpperCase()}`;
    putDoc("custom", code, data);
    if (!id) choose(code);
  }
  return (
    <form className="stack" onSubmit={save}>
      <label className="field">Name<input className="input" name="name" required maxLength={80} defaultValue={current?.name} /></label>
      <label className="field">Teams<span className="soft small">One per line, like "90001 Honeycomb Robotics"</span><textarea className="input" name="teams" required defaultValue={current?.teams.map((t) => `${t.number} ${t.name}`).join("\n")} /></label>
      <label className="field">Matches<span className="soft small">One per line: red 1, red 2, blue 1, blue 2. Add new ones at the end.</span><textarea className="input" name="matches" defaultValue={current?.matches.map((m) => [...m.red, ...m.blue].join(" ")).join("\n")} /></label>
      {error && <p className="bad" role="alert">{error}</p>}
      <div><button className="btn">{id ? "Save changes" : "Create scrimmage"}</button></div>
    </form>
  );
}

function PlanTab({ d }: { d: Data }) {
  const members = state.session!.members;
  const plan = d.code ? getDoc("plan", d.code) : undefined;
  const [off, setOff] = useState<string[]>([]);
  const [shift, setShift] = useState(5);
  if (!d.event) return <NeedEvent />;
  const upcoming = d.event.matches.filter((m) => !m.played && m.level === "qual");
  const load = new Map<string, number>();
  for (const s of Object.values(plan?.slots ?? {})) for (const p of s) if (p) load.set(p, (load.get(p) ?? 0) + 1);
  const make = () => {
    const next = makePlan(upcoming, members.filter((m) => !off.includes(m.id)).map((m) => m.id), d.own, shift);
    // Played matches keep the people who were on them.
    putDoc("plan", d.code!, { slots: { ...plan?.slots, ...next.slots } });
  };
  const assign = (match: string, slot: number, who: string | null) => {
    const row = [...(plan?.slots[match] ?? [null, null, null, null])];
    while (row.length < 4) row.push(null);
    row[slot] = who;
    putDoc("plan", d.code!, { slots: { ...plan?.slots, [match]: row } });
  };
  return (
    <>
      {d.isLead && <section className="card stack">
        <h2>Who is scouting?</h2>
        <div className="chips">{members.map((m) => <button key={m.id} className="chip" aria-pressed={!off.includes(m.id)} onClick={() => setOff(off.includes(m.id) ? off.filter((x) => x !== m.id) : [...off, m.id])}>{m.name}{load.has(m.id) ? ` (${load.get(m.id)})` : ""}</button>)}</div>
        <div className="row"><label className="row">Swap every<select className="input" style={{ width: "auto" }} value={shift} onChange={(e) => setShift(Number(e.target.value))}>{[3, 5, 8, 12].map((n) => <option key={n} value={n}>{n} matches</option>)}</select></label>
          {plan ? <ConfirmButton className="btn main" confirm="Replace the upcoming plan?" onConfirm={make}>Remake plan</ConfirmButton> : <button className="btn main" disabled={!upcoming.length || off.length >= members.length} onClick={make}>Make plan</button>}</div>
        <p className="soft small">{upcoming.length ? `Covers ${upcoming.length} upcoming matches and skips our own robot. Four or more scouts cover every robot.` : "There are no upcoming qualification matches to plan."}</p>
      </section>}
      {plan ? <section className="card"><div className="scroll"><table><thead><tr><th>Match</th><th>Red 1</th><th>Red 2</th><th>Blue 1</th><th>Blue 2</th></tr></thead><tbody>
        {upcoming.map((m) => <tr key={m.id}><td><b>{m.label}</b></td>{seats(m).map((t, i) => {
          const who = plan.slots[m.id]?.[i] ?? null;
          return <td key={i}><span className={`bot ${i < 2 ? "red" : "blue"}`}>{t}</span><br />{t === d.own ? <span className="small soft">Us</span> : d.isLead
            ? <select aria-label={`Scout for ${t} in ${m.label}`} value={who ?? ""} onChange={(e) => assign(m.id, i, e.target.value || null)} style={{ background: "none", border: 0, maxWidth: 110, minHeight: 32 }}><option value="">Open</option>{who && !members.some((x) => x.id === who) && <option value={who}>Former member</option>}{members.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            : <span className={who === d.me ? "" : "soft"}>{who ? memberName(who) : "Open"}</span>}</td>;
        })}</tr>)}
      </tbody></table></div></section> : !d.isLead && <p className="soft">Your leads have not made a plan yet.</p>}
    </>
  );
}

const kindNames: Record<PitKind, string> = { short: "Short answer", long: "Long answer", number: "Number", yesno: "Yes or no", choice: "Pick one", multi: "Pick any", stars: "1 to 5", photo: "Photo", path: "Field drawing" };
function FormTab({ d }: { d: Data }) {
  const qs = d.form.questions;
  const save = (questions: PitQuestion[]) => putDoc("form", String(d.season.year), { questions });
  const patch = (i: number, p: Partial<PitQuestion>) => save(qs.map((q, j) => (j === i ? { ...q, ...p } : q)));
  const move = (i: number, by: number) => { const next = [...qs]; const [q] = next.splice(i, 1); next.splice(i + by, 0, q!); save(next); };
  if (!d.isLead) return <section className="card stack"><h2>Pit questions</h2><ol className="stack">{qs.map((q) => <li key={q.id}>{q.title} <span className="soft small">{kindNames[q.kind]}</span></li>)}</ol><p className="soft">Only leads can edit these.</p></section>;
  return (
    <section className="card stack">
      <h2>Pit questions</h2>
      <p className="soft">Changes reach everyone right away. Removing a question hides its answers but does not erase them.</p>
      <ol className="rows">{qs.map((q, i) => <li key={q.id} className="stack" style={{ padding: "12px 0" }}>
        <div className="row"><input className="input" style={{ flex: "1 1 220px", width: "auto" }} aria-label="Question" maxLength={120} defaultValue={q.title} onBlur={(e) => { if (e.target.value.trim() && e.target.value !== q.title) patch(i, { title: e.target.value.trim() }); }} />
          <span className="soft small" style={{ minWidth: 96 }}>{kindNames[q.kind]}</span>
          <button className="btn slim" aria-label={`Move ${q.title} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button><button className="btn slim" aria-label={`Move ${q.title} down`} disabled={i === qs.length - 1} onClick={() => move(i, 1)}>↓</button>
          <ConfirmButton confirm="Remove it?" onConfirm={() => save(qs.filter((_, j) => j !== i))}>Remove</ConfirmButton></div>
        {(q.kind === "choice" || q.kind === "multi") && <label className="field small">Choices, separated by commas<input className="input" defaultValue={q.options?.join(", ")} onBlur={(e) => patch(i, { options: [...new Set(e.target.value.split(",").map((o) => o.trim().slice(0, 80)).filter(Boolean))].slice(0, 12) })} /></label>}
      </li>)}</ol>
      <form className="row" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); const kind = f.get("kind") as PitKind;
        save([...qs, { id: `q${Date.now().toString(36)}`, title: String(f.get("title")).trim(), kind, ...(kind === "choice" || kind === "multi" ? { options: ["Yes", "No"] } : {}) }]); form.reset(); }}>
        <input className="input" style={{ flex: "1 1 220px", width: "auto" }} name="title" placeholder="New question" aria-label="New question" required maxLength={120} />
        <select className="input" style={{ width: "auto" }} name="kind" aria-label="Answer type">{Object.entries(kindNames).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <button className="btn main" disabled={qs.length >= 40}>Add question</button>
      </form>
    </section>
  );
}

function CheckTab({ d }: { d: Data }) {
  if (!d.event) return <NeedEvent />;
  const { mismatches, scouts } = verify(d.event, d.entries, d.season);
  return (
    <div className="cols">
      <section className="card stack">
        <h2>Worth a second look</h2>
        <p className="soft">Scouted numbers that differ from the official score. Whole-alliance checks need both robots scouted.</p>
        {mismatches.length ? <div className="scroll"><table><thead><tr><th>Match</th><th>Robot</th><th>What</th><th className="n">Scouted</th><th className="n">Official</th></tr></thead><tbody>
          {mismatches.map((m, i) => <tr key={i}><td><a href={`#/match/${m.match.id}`}>{m.match.label}</a></td><td><span className={`bot ${m.color}`}>{m.team ?? "Both"}</span></td><td>{m.label}</td><td className="n">{fmt(m.scouted, Number.isInteger(m.scouted) ? 0 : 1)}</td><td className="n">{m.official}</td></tr>)}
        </tbody></table></div> : <p>{d.entries.length ? "Everything we can check matches." : "Nothing has been scouted yet."}</p>}
      </section>
      <div className="stack">
        <section className="card stack"><h2>By scout</h2>
          {scouts.length ? <table><thead><tr><th>Scout</th><th className="n">Entries</th><th className="n">Correct</th></tr></thead><tbody>{scouts.map((s) => <tr key={s.scout}><td>{memberName(s.scout)}</td><td className="n">{s.entries}</td><td className="n">{s.checked ? `${s.correct} of ${s.checked}` : "–"}</td></tr>)}</tbody></table> : <p className="soft">No entries yet.</p>}
          <p className="small soft">Counts only leave and park, which the referees record for each robot.</p></section>
        <section className="card stack"><h2>Export</h2><p className="soft">Take the data to a spreadsheet, or keep a copy.</p><div className="row"><button className="btn" onClick={() => exportCsv(d, "teams")}>Teams CSV</button><button className="btn" onClick={() => exportCsv(d, "entries")}>Entries CSV</button><button className="btn" onClick={() => exportJson(d)}>Everything (JSON)</button></div></section>
      </div>
    </div>
  );
}

function PeopleTab({ d }: { d: Data }) {
  const { members, workspace } = state.session!;
  const link = `${location.origin}/#/join/${workspace.joinCode}`;
  const act = (method: string, path: string, body?: unknown) => attempt(api(method, path, body).then(() => scheduleSync()));
  return (
    <div className="cols">
      <section className="card stack"><h2>{workspace.name}, {workspace.team}</h2>
        <ul className="rows">{members.map((m) => <li key={m.id} className="row between" style={{ padding: "8px 0", minHeight: 56 }}><span>{m.name}{m.id === d.me && m.name !== "You" ? " (you)" : ""}<br /><span className="small soft">{m.role === "lead" ? "Lead" : "Scout"}</span></span>
          {d.isLead && <span className="row"><button className="btn slim" onClick={() => act("PATCH", `/members/${m.id}`, { role: m.role === "lead" ? "scout" : "lead" })}>{m.role === "lead" ? "Make scout" : "Make lead"}</button>
            {m.id !== d.me && <ConfirmButton confirm="Remove them and change the code?" onConfirm={() => act("DELETE", `/members/${m.id}`)}>Remove</ConfirmButton>}</span>}</li>)}</ul></section>
      {d.isLead && <section className="card stack"><h2>Invite people</h2><p>They open Pitwall, enter this code and their name. No email needed.</p><p className="code">{workspace.joinCode}</p>
        <div className="row"><button className="btn main" onClick={() => void shareLink("Join our scouting", link).catch(() => {})}>Share link</button>
          <ConfirmButton confirm="Old code stops working. Change it?" onConfirm={() => act("POST", "/rotate-code")}>New code</ConfirmButton></div>
        <h3>Recovery key</h3><p className="small soft">Gets a lead back in when every lead has lost their device. Make a new one if it was lost, or if someone who saw it has left.</p>
        <div className="row"><ConfirmButton className="btn slim" confirm="Old key stops working. Make a new one?" onConfirm={() => attempt(api<{ recovery: string }>("POST", "/new-recovery").then((r) => showRecoveryKey(r.recovery)))}>New recovery key</ConfirmButton></div>
        <p className="small soft">Leads choose the event, build the plan and own the pick list. Scouts can record matches and pit answers.</p></section>}
    </div>
  );
}

function DeviceTab() {
  const [theme, set] = useState<Theme>(getTheme());
  const [confirm, setConfirm] = useState("");
  const { me, workspace, signIn, username } = state.session!;
  function account(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    attempt(api("POST", "/account", Object.fromEntries(new FormData(form))).then(() => { form.reset(); setNotice("Saved. Use it to sign in on your other devices."); scheduleSync(); }));
  }
  // Someone already signed out by the server must still be able to clear this device.
  const out = (method: string, path: string, body?: unknown) => attempt(api(method, path, body).catch((e: Error) => { if (!(e instanceof ApiError && e.status === 401)) throw e; }).then(forget).then(() => go("/")));
  return (
    <div className="cols">
      <section className="card stack"><h2>Appearance</h2><div className="chips">{(["auto", "light", "dark"] as const).map((t) => <button key={t} className="chip" aria-pressed={theme === t} onClick={() => { set(t); setTheme(t); }}>{t === "auto" ? "Match device" : t === "light" ? "Light" : "Dark"}</button>)}</div>
        <p className="soft">Light is easier to read in a bright gym.</p></section>
      <section className="card stack"><h2>{me.name}</h2>
        {state.pending > 0 && <p className="warn">{state.pending} changes have not reached the server. Signing out now would lose them.</p>}
        <div className="row"><ConfirmButton confirm={state.pending ? "Lose unsent changes?" : "Sign out?"} onConfirm={() => out("POST", "/logout")}>Sign out</ConfirmButton>
          <ConfirmButton confirm="Leave for good?" onConfirm={() => out("POST", "/leave")}>Leave {workspace.name}</ConfirmButton></div>
        <h3>Your account</h3><p className="soft small">{username ? <>You can sign in anywhere as <b>{username}</b>. Changing the password signs out your other devices.</> : "Sign up to get back to this team on any phone or computer, without the team code."}</p>
        <details key={username} open={!username}><summary>{username ? "Change username or password" : "Sign up"}</summary><form className="stack" onSubmit={account}>
          {username && <label className="field">Current password<input className="input" name="current" type="password" required autoComplete="current-password" /></label>}
          <AccountFields required username={username} />
          <div><button className="btn">{username ? "Change it" : "Sign up"}</button></div></form></details>
        {signIn && signIn.available.length > 0 && <><h3>Sign back in anywhere</h3><p className="soft small">Connect an account and you can get back to this team on any device, without a code. We do not keep your name or email.</p>
          <div className="row">{signIn.available.map((p) => signIn.linked.includes(p)
            ? <ConfirmButton key={p} confirm={`Disconnect ${providerNames[p]}?`} onConfirm={() => attempt(api("DELETE", `/auth/${p}`).then(() => scheduleSync()))}>{`${providerNames[p]} connected`}</ConfirmButton>
            : <ProviderButton key={p} provider={p} link onError={setNotice} />)}</div></>}
        {me.role === "lead" && <><h3>Delete the team</h3><p className="soft small">This erases all scouting for everyone and cannot be undone. Type {workspace.name} to confirm.</p>
          <div className="row"><input className="input" style={{ flex: 1 }} aria-label="Team name" value={confirm} onChange={(e) => setConfirm(e.target.value)} /><button className="btn danger" disabled={confirm !== workspace.name} onClick={() => out("DELETE", "/workspace", { confirm })}>Delete</button></div></>}
      </section>
    </div>
  );
}
