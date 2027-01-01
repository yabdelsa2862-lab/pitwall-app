import { useEffect, useState, type FormEvent } from "react";
import { ApiError, cancelSignUp, dismissRecoveryKey, signIn, signUpWith, state } from "../store.ts";
import { AccountFields, ProviderButton, providerNames, useProviders } from "../SignIn.tsx";
import { go, Icon } from "../ui.tsx";
import scouting from "../pictures/scouting.webp";

type Mode = "join" | "create" | "login";
const titles: Record<Mode, string> = { join: "Join your team", create: "Start a team", login: "Sign in" };
/** Which page each address opens. Everything else shows the launch page to people who are not signed in. */
export const doors: Record<string, Mode> = { join: "join", start: "create", "sign-in": "login" };

/** The team code, typed or from an invite link, kept while GitHub, Google or Apple has the page. */
const INVITE = "pitwall-invite";

/** What people see first: what Pitwall is, a demo, and a way in. */
export function Launch() {
  return (
    <main className="launch">
      <header><b>Pitwall</b><a href="#/sign-in">Sign in</a></header>
      <div className="pitch">
        <h1>Scout every match, even when the gym Wi-Fi quits.</h1>
        <p>Pitwall is scouting for FTC teams. Tap what each robot does, and know who to pick by alliance selection.</p>
        <div className="doors"><a className="btn main" href="#/demo">Try the demo</a><a className="btn" href="#/join">Join with a team code</a></div>
        <p className="new">New here? <a href="#/start">Start a team</a></p>
      </div>
      <img src={scouting} width="390" height="780" alt="The scouting screen: one big button for each thing a robot does, and the points so far." />
    </main>
  );
}

export function Welcome({ mode, code }: { mode: Mode; code?: string }) {
  const [recover, setRecover] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [needsSetupCode, setNeedsSetupCode] = useState(false);
  const providers = useProviders();
  useEffect(() => { if (code) sessionStorage.setItem(INVITE, code); }, [code]);
  const signingUp = signUpWith();
  const account = signingUp && (signingUp.provider === "password" ? "Your account" : providerNames[signingUp.provider]);
  const recovery = state.recoveryKey;
  const switching = state.session && !state.signedOut;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      if ((await signIn(recover && mode === "login" ? "recover" : mode, body)) === "new") { setBusy(false); go("/join"); return; }
      sessionStorage.removeItem(INVITE);
      go(mode === "create" ? "/setup/event" : "/");
    } catch (err) {
      setError((err as Error).message);
      if (mode === "create" && err instanceof ApiError && err.status === 403) setNeedsSetupCode(true);
    }
    setBusy(false);
  }

  if (recovery) {
    return (
      <main className="welcome"><div>
        <h1>Save this key</h1>
        <div className="card">
          <p className="code">{recovery}</p>
          <p>It is the only way back in if every lead loses their device. It is shown once, so put it somewhere your mentor can find it.</p>
          <button className="btn" onClick={() => void navigator.clipboard?.writeText(recovery)}>Copy</button>
          <button className="btn main" onClick={dismissRecoveryKey}>I saved it</button>
        </div>
      </div></main>
    );
  }
  const ready = signingUp && <section className="card"><p><b>{account} is ready.</b> {mode === "create" ? "One last step: name your team." : "One last step: enter your team's code."}</p>
    <div><button type="button" className="btn slim" onClick={() => { cancelSignUp(); if (mode === "login") go("/"); }}>{signingUp.provider === "password" ? "Use another account" : `Do not use ${account}`}</button></div></section>;
  const buttons = !signingUp && providers.map((p) => <ProviderButton key={p} provider={p} link={false} onError={setError} />);
  return (
    <main className="welcome"><div>
      <a className="back" href="#/"><Icon name="back" />Pitwall</a>
      <h1>{titles[mode]}</h1>
      {ready}
      <form className="card" onSubmit={(e) => void submit(e)}>
        {switching && <p className="warn">You are already on {state.session!.workspace.name}. Continuing takes this device off that team{state.pending ? ` and drops ${state.pending} unsent changes` : ""}. <a href="#/">Go back</a></p>}
        {mode === "join" && <label className="field">Team code<input className="input" name="code" defaultValue={code ?? sessionStorage.getItem(INVITE) ?? ""} onChange={(e) => sessionStorage.setItem(INVITE, e.target.value)} required autoCapitalize="characters" autoComplete="off" spellCheck={false} /></label>}
        {mode === "create" && <>
          <label className="field">Team name<input className="input" name="teamName" required maxLength={60} /></label>
          <label className="field">FTC team number<input className="input" name="team" required inputMode="numeric" pattern="[0-9]{1,6}" /></label>
          {needsSetupCode && <label className="field">Setup code<input className="input" name="setupCode" type="password" required autoComplete="off" /></label>}
        </>}
        {mode === "login" && (recover
          ? <label className="field">Recovery key<input className="input" name="recovery" required autoCapitalize="characters" autoComplete="off" spellCheck={false} /></label>
          : <>{buttons}
            <label className="field">Username<input className="input" name="username" required autoCapitalize="none" autoComplete="username" spellCheck={false} /></label>
            <label className="field">Password<input className="input" name="password" type="password" required autoComplete="current-password" /></label></>)}
        {(mode !== "login" || recover) && <label className="field">Your name<span className="soft small">First name or nickname. Teammates see it next to your scouting.</span><input className="input" name="name" required maxLength={40} autoComplete="given-name" /></label>}
        {!signingUp && mode !== "login" && <details><summary>Add a username and password (optional)</summary><div className="stack"><p className="soft small">Then you can get back in on any phone or computer, without the team code.</p><AccountFields required={false} /></div></details>}
        {error && <p className="bad" role="alert">{error}</p>}
        <button className="btn main" disabled={busy}>{mode === "create" ? "Start the team" : mode === "login" && !recover ? "Sign in" : "Join"}</button>
        {mode !== "login" && buttons && buttons.length > 0 && <><p className="or"><span>or</span></p>{buttons}</>}
      </form>
      {mode === "join" ? <p>No code yet? Ask your team's lead, or <a href="#/start">start a team</a>. <a href="#/sign-in">Sign in</a> if you have an account.</p>
        : mode === "create" ? <p>Team already on Pitwall? <a href="#/join">Join with its code</a>.</p>
        : <p>No account? <a href="#/join">Join your team</a> with its code. Forgot the password? Ask a lead to remove you, then join again. <button type="button" className="link" onClick={() => { setRecover(!recover); setError(""); }}>{recover ? "Use a username" : "Use the recovery key"}</button></p>}
    </div></main>
  );
}
