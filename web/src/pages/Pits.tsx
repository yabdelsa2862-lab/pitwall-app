import { useEffect, useRef, useState } from "react";
import { encodeMesh, turnMesh } from "../../../shared/mesh.ts";
import { MODEL_QUESTION, pitId } from "../../../shared/model.ts";
import type { Data } from "../data.ts";
import { deleteDoc, getDoc, putDoc, setNotice } from "../store.ts";
import type { robotView } from "../three/view.ts";
import { ConfirmButton } from "../ui.tsx";
import { robotOf } from "./Live.tsx";
import { photoOf, pitText } from "./Pit.tsx";

/** Every robot in the pits: who has been visited, what they look like and what they said. */
export function Pits({ d }: { d: Data }) {
  const [show, setShow] = useState<"all" | "todo" | "done">("all");
  const [find, setFind] = useState("");
  const q = find.trim().toLowerCase();
  const text = d.form.questions.filter((x) => x.kind !== "photo" && x.kind !== "path" && x.kind !== "long");
  const all = d.event!.teams.map((t) => {
    const answer = (id: string) => getDoc("pit", pitId(d.code!, t.number, id))?.value;
    return { ...t, photo: photoOf(d, t.number), answered: d.form.questions.filter((x) => pitText(answer(x.id))).length, facts: text.map((x) => [x.title, pitText(answer(x.id))] as const).filter(([, v]) => v), model: Boolean(answer(MODEL_QUESTION)) };
  });
  const total = d.form.questions.length;
  const visited = all.filter((t) => t.answered).length;
  const teams = all.filter((t) => (show === "all" || (show === "done") === t.answered > 0) && (!q || String(t.number).startsWith(q) || t.name.toLowerCase().includes(q)));
  return (
    <>
      <div className="row between"><div><h1>Pits</h1><p className="soft num">{visited} of {all.length} teams visited</p></div>
        <input className="input" style={{ maxWidth: 220 }} placeholder="Number or name" aria-label="Find a team" value={find} onChange={(e) => setFind(e.target.value)} /></div>
      <div className="tabs" role="tablist">{([["all", "All"], ["todo", "Not visited"], ["done", "Visited"]] as const).map(([k, label]) => <button key={k} role="tab" aria-selected={show === k} onClick={() => setShow(k)}>{label}</button>)}</div>
      <ul className="pits">{teams.map((t) => (
        <li key={t.number}><a className={`card pit${t.number === d.own ? " own" : ""}`} href={`#/team/${t.number}`}>
          {t.photo ? <img src={t.photo} alt={`Robot of team ${t.number}`} loading="lazy" /> : <span className="nophoto">No photo yet</span>}
          <span className="stack" style={{ gap: 6 }}>
            <b className="name">{t.number} {t.name}</b>
            {t.facts.slice(0, 4).map(([k, v]) => <span key={k} className="small"><span className="soft">{k}</span> {v}</span>)}
            <span className="small soft">{t.answered ? `${t.answered} of ${total} answered${t.model ? ", 3D model" : ""}` : "Not visited"}</span>
          </span>
        </a></li>))}</ul>
      {!teams.length && <p className="soft">{all.length ? "No teams fit that." : "The team list is not out yet."}</p>}
    </>
  );
}

export function RobotModel({ d, team }: { d: Data; team: number }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<ReturnType<typeof robotView>>(undefined);
  const id = pitId(d.code!, team, MODEL_QUESTION);
  const saved = getDoc("pit", id)?.value;
  const look = robotOf(d, team), latest = useRef(look);
  latest.current = look;
  useEffect(() => {
    if (!open) return;
    let gone = false;
    import("../three/view.ts").then(({ robotView }) => {
      if (gone) return;
      view.current = robotView(canvas.current!);
      view.current.set(latest.current);
    }).catch(() => { setOpen(false); setNotice("This device cannot show 3D."); });
    return () => { gone = true; view.current?.dispose(); view.current = undefined; };
  }, [open]);
  useEffect(() => { view.current?.set(latest.current); }, [saved, look.drivetrain, look.launches]);
  const save = (mesh: NonNullable<typeof look.mesh>) => putDoc("pit", id, { value: encodeMesh(mesh) });
  async function add(file: File) {
    setBusy(true);
    try { save(await (await import("../three/import.ts")).importModel(file)); setNotice(null); setOpen(true); }
    catch (e) { setNotice((e as Error).message); }
    setBusy(false);
  }
  return (
    <section className="card stack">
      <h2>Robot in 3D</h2>
      {open && <canvas ref={canvas} className="robot3d" role="img" aria-label={`3D robot of team ${team}`} />}
      <p className="small soft">{look.mesh ? "This model appears on the live field." : "Without a model, the live field shows a stand-in built from the pit answers. You can add a .glb file, for example one an AI generator made from the robot photo."}</p>
      <div className="row">
        <button className="btn slim" onClick={() => setOpen(!open)}>{open ? "Hide" : "Show in 3D"}</button>
        <label className="btn slim">{busy ? "Reading the model" : look.mesh ? "Replace model" : "Add a model"}<input className="sr" type="file" accept=".glb,model/gltf-binary" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void add(f); }} /></label>
        {look.mesh && open && <><button className="btn slim" onClick={() => save(turnMesh(look.mesh!, "up"))}>Turn</button><button className="btn slim" onClick={() => save(turnMesh(look.mesh!, "side"))}>Tip over</button></>}
        {look.mesh && <ConfirmButton confirm="Remove the model?" onConfirm={() => deleteDoc("pit", id)}>Remove</ConfirmButton>}
      </div>
    </section>
  );
}
