import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import type { EventMatch } from "../../shared/model.ts";
import type { Prediction } from "../../shared/analytics.ts";

export function usePath(): string[] {
  const read = () => {
    const hash = location.hash.replace(/^#\/?/, "");
    try { return decodeURIComponent(hash).split("/").filter(Boolean); } catch { return ["not-found"]; } // a mangled link
  };
  const [path, setPath] = useState(read);
  useEffect(() => {
    const on = () => { setPath(read()); scrollTo(0, 0); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return path;
}
export const go = (to: string) => { location.hash = to; };
export const fmt = (n: number | null | undefined, digits = 0) => (n === null || n === undefined || Number.isNaN(n) ? "–" : n.toFixed(digits));
export const matchTime = (m: EventMatch) => (m.time ? new Date(m.time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");

/** One broken screen should not take the whole app down in the middle of an event. */
export class Safety extends Component<{ page: string; children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  override componentDidUpdate(before: { page: string }) {
    if (this.state.broken && before.page !== this.props.page) this.setState({ broken: false });
  }
  override render() {
    if (!this.state.broken) return this.props.children;
    return <section className="card stack" role="alert"><h1>This page could not open</h1><p>What you scouted is safe on this device. Try another page, or load Pitwall again.</p>
      <div><button className="btn main" onClick={() => location.reload()}>Load again</button></div></section>;
  }
}

/** Asks for a second tap instead of opening a dialog. */
export function ConfirmButton({ children, confirm, onConfirm, className = "btn danger slim" }:
  { children: ReactNode; confirm: string; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button type="button" className={className} onClick={() => {
      if (armed) { setArmed(false); clearTimeout(timer.current); onConfirm(); }
      else { setArmed(true); timer.current = setTimeout(() => setArmed(false), 4000); }
    }}>{armed ? confirm : children}</button>
  );
}

export function Side({ teams, color, own, scouted }: { teams: number[]; color: "red" | "blue"; own: number; scouted?: (t: number) => boolean }) {
  return (
    <span className={`side ${color}`}>
      {teams.map((t) => (
        <span key={t} className={`bot${t === own ? " own" : ""}`}>{t}
          {scouted?.(t) && <span className="tick" title="Scouted">✓<span className="sr"> scouted</span></span>}
        </span>
      ))}
    </span>
  );
}

export function Odds({ p }: { p: Prediction }) {
  const red = Math.round(p.redWin * 100);
  return (
    <div className="odds">
      <div className="oddsnum"><span>Red {red}%</span><span>Blue {100 - red}%</span></div>
      <div className="oddsbar" aria-hidden><i className="r" style={{ flex: Math.max(red, 1) }} /><i className="b" style={{ flex: Math.max(100 - red, 1) }} /></div>
      <div className="row between small soft num"><span>About {fmt(p.red)} points</span><span>About {fmt(p.blue)} points</span></div>
    </div>
  );
}

export interface Bar { label: string; auto: number; teleop: number; note?: string }
/** Points per match, auto stacked under teleop. Tap or focus a bar to read it. */
export function MatchBars({ bars, average }: { bars: Bar[]; average: number }) {
  const [at, setAt] = useState<number | null>(null);
  // Drawn at its real width, so the labels stay readable on a phone.
  const [W, setW] = useState(320);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e!.contentRect.width))));
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  const H = 200, left = 30, bottom = 22, top = 14;
  const peak = Math.max(20, average, ...bars.map((b) => b.auto + b.teleop));
  const step = [5, 10, 20, 25, 50, 100, 200].find((s) => peak / s <= 4) ?? 500;
  const max = Math.ceil(peak / step) * step;
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  const slot = (W - left) / bars.length;
  const w = Math.min(40, slot * 0.66);
  const b = at === null ? null : bars[at];
  const column = (x: number, y0: number, y1: number) => {
    const r = Math.min(4, w / 2, y1 - y0);
    return `M${x},${y1}V${y0 + r}Q${x},${y0} ${x + r},${y0}H${x + w - r}Q${x + w},${y0} ${x + w},${y0 + r}V${y1}Z`;
  };
  return (
    <div className="stack" ref={box}>
      <div className="legend"><span><i style={{ background: "var(--auto)" }} />Auto</span><span><i style={{ background: "var(--teleop)" }} />TeleOp</span></div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Scouted points per match" onPointerLeave={() => setAt(null)}>
        {Array.from({ length: max / step + 1 }, (_, i) => i * step).map((v) => (
          <g key={v}><line x1={left} x2={W} y1={y(v)} y2={y(v)} stroke="var(--line)" /><text x={left - 6} y={y(v) + 4} textAnchor="end">{v}</text></g>
        ))}
        {bars.map((d, i) => {
          const x = left + slot * i + (slot - w) / 2;
          const split = y(d.auto), roof = y(d.auto + d.teleop);
          const gap = d.auto > 0 && d.teleop > 0 ? 2 : 0;
          return (
            <g key={i} tabIndex={0} role="img" aria-label={`${d.label}: ${fmt(d.auto)} auto, ${fmt(d.teleop)} teleop`}
              onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)} onFocus={() => setAt(i)} opacity={at === null || at === i ? 1 : 0.5}>
              <rect x={left + slot * i} y={top} width={slot} height={H - top - bottom} fill="transparent" />
              {d.auto > 0 && (d.teleop > 0 ? <rect x={x} y={split} width={w} height={y(0) - split} fill="var(--auto)" /> : <path d={column(x, split, y(0))} fill="var(--auto)" />)}
              {d.teleop > 0 && <path d={column(x, roof, Math.max(roof + 1, split - gap))} fill="var(--teleop)" />}
              {(i % Math.ceil(34 / slot) === 0) && <text x={x + w / 2} y={H - 5} textAnchor="middle">{d.label}</text>}
            </g>
          );
        })}
        <line x1={left} x2={W} y1={y(average)} y2={y(average)} stroke="var(--soft)" strokeWidth="1.5" strokeDasharray="6 4" pointerEvents="none" />
      </svg>
      <p className="tip" aria-live="polite">{b ? <><b>{b.label}</b> {fmt(b.auto + b.teleop)} points: {fmt(b.auto)} auto, {fmt(b.teleop)} teleop{b.note ? `. ${b.note}` : ""}</> : <span className="soft">Dashed line is the average, {fmt(average, 1)}.</span>}</p>
    </div>
  );
}

const paths = {
  back: "M15 5l-7 7 7 7", home: "M3 11l9-8 9 8v10h-6v-7H9v7H3z", matches: "M3 5h18M3 12h18M3 19h11", teams: "M4 20V9M10 20V4M16 20v-8M22 20H2",
  picks: "M4 6l2 2 3-4M4 17l2 2 3-4M13 6h8M13 17h8", setup: "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6",
};
export const Icon = ({ name }: { name: keyof typeof paths }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={paths[name]} /></svg>
);
