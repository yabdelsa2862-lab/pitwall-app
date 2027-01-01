import font from "@fontsource/roboto/files/roboto-latin-500-normal.woff2?url";
import { useEffect, useMemo, useRef, useState } from "react";
import { elapsedNow, follower, MATCH_SECONDS, type Now } from "../../../shared/clock.ts";
import type { EventMatch, PathStrokes } from "../../../shared/model.ts";
import type { Data } from "../data.ts";
import { readBoard } from "../stream/read.ts";
import type { FieldRobot } from "../three/view.ts";
import { currentMatch, Field, LiveClock, robotOf } from "./Live.tsx";

const SAMPLE: EventMatch = { id: "test", label: "Test match", level: "qual", order: 1, played: false, red: [11111, 22222], blue: [33333, 44444] };
const PATHS: PathStrokes[] = [[[430, 930, 300, 860, 260, 640, 300, 520]], [[430, 70, 280, 130, 130, 200, 90, 260, 250, 330]]];
const SPEEDS = [1, 4, 10];
/** What the pretend teams score, by seconds into the match. */
const POINTS = [[9, "red", 20], [16, "blue", 20], [27, "red", 5], [28, "blue", 3], [52, "blue", 20], [71, "red", 20], [96, "red", 20], [118, "blue", 20], [139, "red", 12], [150, "blue", 9]] as const;

/** A pretend event stream, read by the very same code as a real one, so the live field can be tried any day. */
export function LiveTest({ d }: { d: Data }) {
  const match = useMemo(() => { const m = d.event && currentMatch(d.event.matches); return m && m.red.length >= 2 && m.blue.length >= 2 ? { ...m, red: m.red.slice(0, 2), blue: m.blue.slice(0, 2), played: false } : SAMPLE; }, [d.event]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [run, setRun] = useState(0);
  const [speed, setSpeed] = useState(4);
  const [seen, setSeen] = useState<{ now: Now; at: number } | null>(null);
  const [ready, setReady] = useState(false);
  const time = useRef({ t: -4, last: 0, speed }); // the pretend stream's own time, in seconds from the start of the match
  time.current.speed = speed;

  useEffect(() => {
    const f = new FontFace("Scoreboard", `url(${font})`);
    f.load().then(() => { document.fonts.add(f); setReady(true); }, () => {});
  }, []);
  useEffect(() => {
    if (!ready || !run) return;
    time.current.t = -4; time.current.last = performance.now();
    setSeen(null);
    const f = follower(), g = canvas.current!.getContext("2d", { willReadFrequently: true })!;
    let asked = -Infinity;
    const timer = setInterval(() => {
      const c = time.current, at = performance.now();
      c.t += ((at - c.last) / 1000) * c.speed; c.last = at;
      draw(g, match, c.t);
      if (c.t - asked < 0.9) return;
      asked = c.t;
      const b = readBoard(g.getImageData(0, 0, 1280, 720)), n = b && f.see([match], b, c.t * 1000);
      if (n) setSeen({ now: n, at: c.t * 1000 });
      if (c.t > MATCH_SECONDS + 4) clearInterval(timer);
    }, 50);
    return () => clearInterval(timer);
  }, [run, ready, match]);
  useEffect(() => { if (ready && !run) draw(canvas.current!.getContext("2d", { willReadFrequently: true })!, match, -4); }, [ready, run, match]);

  const robots = useMemo(() => ([["red", match.red], ["blue", match.blue]] as const).flatMap(([color, teams]) => teams.map((t, i): FieldRobot => {
    const r = d.code ? robotOf(d, t) : { team: t };
    return { ...r, color, path: r.path ?? PATHS[i] };
  })), [match, d.version]);
  const elapsed = () => (seen ? elapsedNow(seen.now, seen.at, time.current.t * 1000) : 0);
  const over = seen !== null && seen.now.elapsed >= MATCH_SECONDS;
  return (
    <>
      <div className="row between"><div><h1>Test the live field</h1><p className="soft">A pretend match. Nothing here is saved or shown to your team.</p></div><a className="btn slim" href="#/live">Back to live</a></div>
      <div className="row">
        <button className="btn main slim" disabled={!ready} onClick={() => setRun(run + 1)}>{run ? "Start again" : "Start the test"}</button>
        <div className="tabs" role="tablist" aria-label="Speed">{SPEEDS.map((s) => <button key={s} role="tab" aria-selected={speed === s} onClick={() => setSpeed(s)}>{s === 1 ? "Real speed" : `${s} times faster`}</button>)}</div>
      </div>
      <LiveClock now={seen?.now ?? null} elapsed={elapsed} />
      <Field robots={robots} elapsed={seen?.now.running ? elapsed : null} sync={`${run}`} />
      <div className="cols">
        <section className="card stack"><h2>Pretend stream</h2>
          <canvas ref={canvas} className="player" width={1280} height={720} role="img" aria-label="Pretend event stream with a scoreboard" /></section>
        <section className="card stack"><h2>What this checks</h2>
          <p>{over ? "It works on this device: the match, clock and score above were all read from the pretend video." : "Pitwall reads the match, clock and score from the picture of the scoreboard, the same way it reads a real stream. The field, clock and score follow what it reads."}</p>
          <p className="small soft">Robots without an auto path from your scouts get a made-up one here.</p></section>
      </div>
    </>
  );
}

function draw(g: CanvasRenderingContext2D, m: EventMatch, t: number) {
  const box = (c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const text = (s: string, x: number, y: number, size: number, c: string, align: CanvasTextAlign = "center") => { g.fillStyle = c; g.font = `${size}px Scoreboard`; g.textAlign = align; g.fillText(s, x, y); };
  box("#3a3d42", 0, 0, 1280, 550);
  text("TEST STREAM", 640, 260, 64, "#fff"); text("No camera in the test", 640, 320, 30, "#c9ccd1");
  box("#000", 0, 548, 1280, 52); text("Pitwall test", 445, 583, 25, "#fff"); text(m.label, 887, 583, 25, "#fff");
  box("#ed1c24", 0, 600, 640, 120); box("#0066b3", 640, 600, 640, 120); box("#7d0f12", 0, 615, 303, 105); box("#004475", 977, 615, 303, 105);
  box("#fff", 304, 615, 119, 105); box("#fff", 857, 615, 119, 105); box("#fff", 572, 600, 137, 120); box("#000", 304, 667, 119, 1); box("#000", 857, 667, 119, 1);
  m.red.forEach((n, i) => text(String(n), 417, 649 + i * 53, 27, "#000", "right"));
  m.blue.forEach((n, i) => text(String(n), 862, 649 + i * 53, 27, "#000", "left"));
  const s = t <= 0 ? 150 : t < 30 ? Math.ceil(150 - t) : t < 38 ? Math.ceil(38 - t) : Math.max(0, Math.ceil(MATCH_SECONDS - t));
  text(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, 640, 685, 59, "#000");
  text("Red", 498, 642, 20, "#fff"); text("Blue", 782, 642, 20, "#fff");
  for (const [side, x] of [["red", 498], ["blue", 782]] as const) text(String(POINTS.reduce((n, [at, who, p]) => n + (who === side && t >= at ? p : 0), 0)), x, 704, 52, "#fff");
}
