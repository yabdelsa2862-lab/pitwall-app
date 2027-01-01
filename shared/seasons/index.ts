import type { Season } from "../season.ts";
import { biobuzz } from "./2026-biobuzz.ts";

export const seasons: Record<number, Season> = { [biobuzz.year]: biobuzz };
export const currentSeason: Season = biobuzz;
