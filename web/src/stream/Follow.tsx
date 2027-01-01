import { useEffect, useRef, useState } from "react";
import { follower, matchOnBoard, worthSaving, type Board } from "../../../shared/clock.ts";
import type { Data } from "../data.ts";
import { deleteDoc, getDoc, putDoc, savedAt, setNotice } from "../store.ts";
import { canCapture, capture } from "./capture.ts";
import { playerFor } from "./links.ts";

/** Plays the event's stream and lets one computer keep the whole team's live field in step with it. */
export function Follow({ d, match }: { d: Data; match?: string }) {
  const code = d.code!, key = `pitwall-stream:${code}`;
  const [own, setOwn] = useState(() => localStorage.getItem(key) ?? "");
  const [typing, setTyping] = useState(false);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement>(null), stop = useRef<() => void>(undefined);
  const matches = useRef(d.event!.matches);
  matches.current = d.event!.matches;
  const link = own || d.event!.stream || "";
  const player = playerFor(link, location.hostname);
  const now = getDoc("now", code);
  const gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; stop.current?.(); }; }, []);

  async function start(other = false) {
    const f = follower();
    let missed = 0;
    const read = (b: Board | null) => {
      const at = Date.now(), n = b && f.see(matches.current, b, at);
      if (n) {
        missed = 0;
        const label = matches.current.find((m) => m.id === n.match)?.label;
        setStatus(`Following ${label}. Keep this page open, captions off, and the mouse off the video.`);
        if (worthSaving(n, getDoc("now", code), savedAt("now", code), at)) putDoc("now", code, n);
      } else if (b && !matchOnBoard(matches.current, b)) setStatus(`The scoreboard shows ${[...b.red, ...b.blue].join(", ")}, which is not a match on this schedule. It may be a practice match.`);
      else if (++missed > 6) setStatus("No scoreboard in the picture. It is read whenever the video shows it. Keep the whole video on screen, with captions off.");
    };
    try {
      setStatus("Looking for the scoreboard");
      stop.current = await capture(() => (other ? null : frame.current), read, () => { stop.current = undefined; setStatus(null); });
      if (gone.current) stop.current(); // left the page while the browser was still asking
    } catch (e) {
      setStatus(null);
      if ((e as Error).name !== "NotAllowedError") setNotice("This browser could not share the video. Use Chrome or Edge on a computer.");
    }
  }
  const save = (text: string) => { setOwn(text); if (text) localStorage.setItem(key, text); else localStorage.removeItem(key); };

  return (
    <section className="card stack">
      <div className="row between"><h2>Event stream</h2>
        <div className="row">
          {player && <button className="btn slim" onClick={() => { if (open) stop.current?.(); setOpen(!open); }}>{open ? "Hide" : "Watch here"}</button>}
          {link && /^https:/.test(link) && <a className="btn slim" href={link} target="_blank" rel="noreferrer">Open the stream</a>}
          {<button className="btn slim" onClick={() => setTyping(!typing)}>{link ? "Change link" : "Add a link"}</button>}
        </div></div>
      {typing && <label className="field"><span>YouTube or Twitch link</span>
        <input className="input" type="url" value={own} placeholder={d.event!.stream ?? "https://www.youtube.com/live/"} onChange={(e) => save(e.target.value.trim())} /></label>}
      {open && player && <iframe ref={frame} className="player" src={player} title="Event stream" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
      {canCapture() && (link || status) && <>
        <div className="row">
          {status ? <button className="btn slim" onClick={() => stop.current?.()}>Stop following</button>
            : <button className="btn main slim" disabled={Boolean(player) && !open} onClick={() => void start()}>Follow the stream</button>}
          {!status && player && <button className="btn slim" onClick={() => void start(true)}>Use another tab</button>}
        </div>
        <p className="small soft" role="status">{status ?? (player
          ? open ? "Your browser asks to share this tab. Pitwall then reads the match, clock and score from the video, and every phone on your team follows along. If the video says it is unavailable, open the stream, make it full screen, and use that tab." : "Press Watch here first. Only one computer on your team has to do this."
          : "This stream cannot play inside Pitwall. Open it in another tab, make it full screen, then press Follow and choose that tab.")}</p>
      </>}
      {!canCapture() && link && <p className="small soft">To keep everyone's live field in step with the video, open this page in Chrome on a computer and follow the stream there.</p>}
      {!link && <p className="small soft">FTC lists no stream for this event.</p>}
      {match && !status && <div className="row">
        <button className="btn slim" onClick={() => putDoc("now", code, { match, elapsed: 0, running: true })}>Match started</button>
        {now && <button className="btn slim" onClick={() => deleteDoc("now", code)}>Clear the clock</button>}
        <span className="small soft">At the event? Tap when it starts, and everyone gets the clock.</span>
      </div>}
    </section>
  );
}
