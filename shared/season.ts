/**
 * A season is data, not code: the scouting form, the points and the official-score checks all
 * come from one of these objects. Supporting next year's game means adding one file.
 */
export type Phase = "auto" | "teleop" | "observe";

export interface ScoutField {
  id: string;
  label: string;
  phase: Phase;
  kind: "count" | "toggle" | "rating";
  /** Match points per unit. Leave out for things we track but the game does not score. */
  points?: number;
  max?: number;
  hint?: string;
}

/** The name to use where auto and teleop fields sit side by side. */
export const fieldName = (f: ScoutField) => (f.phase === "auto" ? `Auto ${f.label.toLowerCase()}` : f.label);

/** Compares what scouts recorded with what the referees recorded. */
export interface OfficialCheck {
  label: string;
  fields: string[];
  /** "robot" checks one robot exactly; "alliance" needs both robots scouted. */
  scope: "robot" | "alliance";
  official: (score: Record<string, number>, station: 0 | 1) => number | undefined;
}

export interface Season {
  year: number;
  name: string;
  /** The most game pieces a robot may hold at once, and the rule that says so. */
  carry: { limit: number; rule: string };
  fields: ScoutField[];
  checks: OfficialCheck[];
  /** Numeric alliance score fields to request from FTCScout. */
  scoreFields: string[];
  bonusRp: { label: string; earned: (score: Record<string, number>) => boolean }[];
}

export interface Alliances<T> { red: T; blue: T }
export type Color = keyof Alliances<unknown>;
