import { useRef, useState, type PointerEvent } from "react";
import { pitId, pitLimit, type PathStrokes, type PitKind, type PitQuestion, type PitValue } from "../../../shared/model.ts";
import type { Season } from "../../../shared/season.ts";
import type { Data } from "../data.ts";
import { getDoc, putDoc, setNotice } from "../store.ts";

export function pitText(v: PitValue | undefined): string {
  if (v === undefined || v === null || v === "") return "";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return typeof v[0] === "string" ? v.join(", ") : v.length ? "Drawn" : "";
  return typeof v === "string" && v.startsWith("data:") ? "Photo" : String(v);
}

// The server does not know which kind of question an answer belongs to, so a photo or drawing is
// checked here before it is shown as one.
const asPhoto = (v: PitValue | undefined) => (typeof v === "string" && v.startsWith("data:image/jpeg;base64,") ? v : undefined);
const asPath = (v: PitValue | undefined) => (Array.isArray(v) && v.length && v.every((s) => Array.isArray(s) && s.length >= 2) ? (v as PathStrokes) : undefined);
function firstAnswer<T>(d: Data, team: number, kind: PitKind, as: (v: PitValue | undefined) => T | undefined): T | undefined {
  for (const q of d.form.questions) {
    const found = q.kind === kind ? as(getDoc("pit", pitId(d.code!, team, q.id))?.value) : undefined;
    if (found) return found;
  }
}
export const photoOf = (d: Data, team: number) => firstAnswer(d, team, "photo", asPhoto);
export const pathOf = (d: Data, team: number) => firstAnswer(d, team, "path", asPath);

/** Shrinks a photo until it fits in one record, so it syncs quickly on bad Wi-Fi. */
async function shrink(file: File): Promise<string> {
  const image = await createImageBitmap(file);
  for (const [size, quality] of [[900, 0.7], [700, 0.6], [500, 0.5], [320, 0.4]] as const) {
    const scale = Math.min(1, size / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", quality);
    if (url.length < 200_000) return url;
  }
  throw new Error("too big");
}

const line = (s: number[]) => s.reduce((out, n, i) => out + (i === 0 ? "M" : i % 2 ? "," : " L") + n, "");

function PathPad({ value, set }: { value: PathStrokes; set: (v: PathStrokes) => void }) {
  const [live, setLive] = useState<number[] | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const at = (e: PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const clamp = (n: number) => Math.round(Math.max(0, Math.min(1000, n * 1000)));
    return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)] as const;
  };
  const strokes = live ? [...value, live] : value;
  return (
    <div className="stack">
      <svg ref={svg} className="pathpad" viewBox="0 0 1000 1000" role="img" aria-label="Field from above, drawing area"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setLive([...at(e)]); }}
        onPointerMove={(e) => {
          if (!live || live.length >= 2000) return;
          const [x, y] = at(e);
          if (Math.hypot(x - live.at(-2)!, y - live.at(-1)!) > 12) setLive([...live, x, y]);
        }}
        onPointerUp={() => { if (live && live.length > 2 && value.length < 20) set([...value, live]); setLive(null); }}
        onPointerCancel={() => setLive(null)}>
        {[1, 2, 3, 4, 5].map((i) => <path key={i} d={`M${(i * 1000) / 6},0V1000M0,${(i * 1000) / 6}H1000`} stroke="var(--line)" strokeWidth="4" />)}
        <g opacity=".4">{([["#e5383b", 0], ["#2f6fed", 180]] as const).map(([c, turn]) => <g key={c} transform={`rotate(${turn} 500 500)`} fill={c}>
          <rect x="0" y="170" width="76" height="160" /><rect x="0" y="986" width="160" height="14" /><rect x="342" y="330" width="138" height="340" rx="12" /></g>)}
          {[[17, 667], [333, 17], [983, 333], [667, 983]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="19" fill="#d9a520" />)}</g>
        {strokes.map((s, i) => <g key={i}><path d={line(s)} fill="none" stroke="var(--ink)" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" /><circle cx={s[0]} cy={s[1]} r="24" fill="var(--signal)" stroke="var(--ink)" strokeWidth="8" /></g>)}
      </svg>
      <div className="row"><button type="button" className="btn slim" disabled={!value.length} onClick={() => set(value.slice(0, -1))}>Undo</button>
        <button type="button" className="btn slim" disabled={!value.length} onClick={() => set([])}>Clear</button><span className="small soft">Draw it as if they were red, on the left, with the audience at the bottom. Each line starts at the dot.</span></div>
    </div>
  );
}

function Question({ q, season, value, set }: { q: PitQuestion; season: Season; value: PitValue | undefined; set: (v: PitValue) => void }) {
  const [text, setText] = useState(pitText(value));
  const [seen, setSeen] = useState(value);
  // Pick up a teammate's edit when it arrives.
  if (seen !== value) { setSeen(value); if (pitText(value) !== text) setText(pitText(value)); }
  const carry = pitLimit(q, season);
  if (carry) return <>
    <div className="rate" role="group" aria-label={`${q.title}, 1 to ${carry.limit}`}>{Array.from({ length: carry.limit }, (_, i) => i + 1).map((n) => <button key={n} type="button" aria-pressed={value === n} onClick={() => set(value === n ? null : n)}>{n}</button>)}</div>
    <span className="small soft">{typeof value === "number" && value > carry.limit ? `Saved as ${value}, but ` : ""}{carry.limit} is the most allowed (rule {carry.rule}).</span>
  </>;
  switch (q.kind) {
    case "short": return <input className="input" aria-label={q.title} maxLength={200} value={text} onChange={(e) => { setText(e.target.value); set(e.target.value); }} />;
    case "long": return <textarea className="input" aria-label={q.title} maxLength={2000} value={text} onChange={(e) => { setText(e.target.value); set(e.target.value); }} />;
    case "number": return <input className="input" style={{ maxWidth: 160 }} type="number" aria-label={q.title} value={text} onChange={(e) => { setText(e.target.value); set(e.target.value === "" ? null : Number(e.target.value)); }} />;
    case "yesno": return <div className="chips">{[true, false].map((b) => <button key={String(b)} type="button" className="chip" aria-pressed={value === b} onClick={() => set(value === b ? null : b)}>{b ? "Yes" : "No"}</button>)}</div>;
    case "choice": return <div className="chips">{q.options?.map((o) => <button key={o} type="button" className="chip" aria-pressed={value === o} onClick={() => set(value === o ? null : o)}>{o}</button>)}</div>;
    case "multi": {
      const on = Array.isArray(value) ? value.filter((x) => typeof x === "string") : [];
      return <div className="chips">{q.options?.map((o) => <button key={o} type="button" className="chip" aria-pressed={on.includes(o)} onClick={() => set(on.includes(o) ? on.filter((x) => x !== o) : [...on, o])}>{o}</button>)}</div>;
    }
    case "stars": return <div className="rate" role="group" aria-label={`${q.title}, 1 to 5`}>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-pressed={value === n} onClick={() => set(value === n ? null : n)}>{n}</button>)}</div>;
    case "path": return <PathPad value={asPath(value) ?? []} set={set} />;
    case "photo": return <div className="stack">
      {asPhoto(value) && <img className="photo" src={asPhoto(value)} alt="Robot" />}
      <div className="row"><label className="btn slim">{value ? "Replace photo" : "Add photo"}<input className="sr" type="file" accept="image/*" onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) shrink(file).then(set, () => setNotice("That photo could not be read. Try a different one."));
      }} /></label>{value && <button type="button" className="btn slim" onClick={() => set(null)}>Remove</button>}</div>
    </div>;
  }
}

export function PitFormView({ d, team }: { d: Data; team: number }) {
  return (
    <section className="card stack">
      <h2>Pit scouting</h2>
      {d.form.questions.map((q) => {
        const id = pitId(d.code!, team, q.id);
        return <div key={q.id} className="stack" style={{ gap: 6 }}><b>{q.title}</b><Question q={q} season={d.season} value={getDoc("pit", id)?.value} set={(value) => putDoc("pit", id, { value })} /></div>;
      })}
      {!d.form.questions.length && <p className="soft">The pit form is empty. A lead can add questions in Setup.</p>}
    </section>
  );
}
