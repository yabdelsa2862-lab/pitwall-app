import { pitId } from "../../shared/model.ts";
import { fieldName } from "../../shared/season.ts";
import { memberName, type Data } from "./data.ts";
import { saveFile } from "./platform.ts";
import { getDoc, listDocs } from "./store.ts";
import { pitText } from "./pages/Pit.tsx";

type Cell = string | number | null | undefined;
function toCsv(rows: Cell[][]): string {
  return rows.map((r) => r.map((c) => {
    if (typeof c === "number") return String(Math.round(c * 100) / 100);
    // Spreadsheets run cells that start with these as formulas; notes are typed by anyone.
    const s = (c ?? "").replace(/^(?=[=+\-@\t\r])/, "'");
    return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  }).join(",")).join("\r\n");
}

export function exportCsv(d: Data, what: "teams" | "entries") {
  if (!d.event) return;
  const fields = d.season.fields;
  const pit = d.form.questions;
  const rows: Cell[][] = what === "teams"
    ? [["Team", "Name", "Rank", "Estimated points", "Scouted average", "Median", "Best", "Std dev", "Matches scouted", "OPR", "Auto OPR", "TeleOp OPR", ...fields.map(fieldName), ...pit.map((q) => q.title)],
      ...[...d.stats.values()].map((s): Cell[] => [s.team, s.name, s.rank, s.rating, s.mean, s.scouted ? s.median : null, s.scouted ? s.best : null, s.scouted > 1 ? s.spread : null, s.scouted, s.opr?.total, s.opr?.auto, s.opr?.teleop,
        ...fields.map((f) => (s.scouted ? s.fields[f.id] : null)), ...pit.map((q) => pitText(getDoc("pit", pitId(d.code!, s.team, q.id))?.value))])]
    : [["Match", "Team", "Scout", ...fields.map(fieldName), "Notes"],
      ...d.entries.map((e): Cell[] => [d.event!.matches.find((m) => m.id === e.match)?.label ?? e.match, e.team, memberName(e.scout), ...fields.map((f) => e.entry.v[f.id] ?? 0), e.entry.note])];
  saveFile(`pitwall-${d.code}-${what}.csv`, "text/csv", `\uFEFF${toCsv(rows)}`);
}

export function exportJson(d: Data) {
  if (!d.event) return;
  const at = `${d.code}/`;
  saveFile(`pitwall-${d.code}.json`, "application/json", JSON.stringify({
    exported: new Date().toISOString(), event: d.event, form: d.form,
    entries: d.entries.map((e) => ({ ...e, scout: memberName(e.scout) })), pit: listDocs("pit", at), picks: listDocs("pick", at),
  }, null, 1));
}
