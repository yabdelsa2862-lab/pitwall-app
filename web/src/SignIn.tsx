import { useEffect, useState } from "react";
import type { Provider } from "../../shared/model.ts";
import { api, beginSignIn, finishSignIn } from "./store.ts";
import { go } from "./ui.tsx";

export const providerNames: Record<Provider, string> = { github: "GitHub", google: "Google", apple: "Apple" };
const marks: Record<Provider, React.ReactNode> = {
  github: <svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" /></svg>,
  google: <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>,
  apple: <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M16.37 12.79c-.02-2.33 1.9-3.45 1.99-3.5-1.08-1.59-2.77-1.8-3.37-1.83-1.43-.15-2.8.84-3.53.84-.73 0-1.85-.82-3.04-.8-1.57.02-3.01.91-3.82 2.31-1.63 2.82-.42 7 1.17 9.29.78 1.12 1.7 2.38 2.92 2.33 1.17-.05 1.61-.76 3.03-.76 1.41 0 1.81.76 3.05.73 1.26-.02 2.06-1.14 2.83-2.27.89-1.3 1.26-2.56 1.28-2.63-.03-.01-2.46-.94-2.51-3.71zM14.04 5.95c.64-.78 1.08-1.86.96-2.95-.93.04-2.05.62-2.72 1.4-.6.69-1.12 1.8-.98 2.86 1.04.08 2.1-.53 2.74-1.31z" /></svg>,
};

export function ProviderButton({ provider, link, onError }: { provider: Provider; link: boolean; onError: (text: string) => void }) {
  return <button type="button" className={`btn provider ${provider}`} onClick={() => void beginSignIn(provider, link).catch((e: Error) => onError(e.message))}>{marks[provider]}{link ? "Connect" : "Continue with"} {providerNames[provider]}</button>;
}

/** The rules match the server's, which has the last word. */
export function AccountFields({ required, username }: { required: boolean; /** The one they already have. */ username?: string }) {
  return <>
    <label className="field">Username<input className="input" name="username" required={required} defaultValue={username} minLength={3} maxLength={24} autoCapitalize="none" autoComplete="username" spellCheck={false} /></label>
    <label className="field">{username ? "New password" : "Password"}<span className="soft small">At least 10 characters. A few words together work well.</span><input className="input" name="password" type="password" required={required} minLength={10} maxLength={200} autoComplete="new-password" /></label>
  </>;
}

/** The sign-ins this site offers. Empty while loading, offline, or when none are set up. */
export function useProviders(): Provider[] {
  const [list, set] = useState<Provider[]>([]);
  useEffect(() => { api<Provider[]>("GET", "/auth/providers").then(set, () => {}); }, []);
  return list;
}

const problems: Record<string, string> = {
  cancelled: "Sign-in was canceled or took too long.",
  failed: "The sign-in did not go through. Try again in a minute.",
};

/** Where GitHub, Google and Apple send people back to. */
export function SignedIn({ result }: { result: string }) {
  const [error, setError] = useState(problems[result] ?? "");
  useEffect(() => {
    if (problems[result]) return;
    finishSignIn(result).then((how) => go(how === "linked" ? "/setup/device" : how === "new" ? "/join" : "/"), (e: Error) => setError(e.message));
  }, [result]);
  return (
    <main className="welcome"><div className="card">
      {error ? <><p role="alert">{error}</p><a className="btn main" href="#/">Go back</a></> : <p role="status">Signing you in</p>}
    </div></main>
  );
}
