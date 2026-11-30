import type { Coordinate } from "../types.js";
export type Place = [string, string, number, number];
export type YearEvent = [number, string];
export interface YearQuestion {
  event: YearEvent;
  timeline: YearEvent[];
}
export interface Country {
  id: string;
  name: string;
  neighbours: string[];
}
export type CountryGraph = Map<string, Country>;
export type BorderRow = [string, string, string[]];
/** A Shapes question: country id, recognisability level (1 easy to 3 hard),
 * the outline the player sees, and remote parts shown only on the answer map. */
export type ShapeRow = [string, number, string, string];
export type RotData =
  | { kind: "maprot"; land: string; items: Place[] }
  | { kind: "yearrot"; items: YearEvent[] }
  | { kind: "borderrot"; graph: CountryGraph; items: string[][] }
  | {
      kind: "shaperot";
      countries: Country[];
      items: ShapeRow[];
      world: string[];
    };
export type RotQuestion = Place | YearQuestion | string[] | ShapeRow;
export type RotAnswer = Coordinate | number | string[] | string | null;
export interface RotState {
  seed: string;
  index: number;
  answers: RotAnswer[];
  draft: number[] | string[];
}
export interface RotSession {
  slot?: string;
  questions: RotQuestion[];
  state: RotState;
}
export type RotAction =
  | { type: "next" | "submit" | "skip" | "undo" | "clear-position" }
  | { type: "position"; point: number[] }
  | { type: "place"; slot: number }
  | { type: "add"; country: string }
  | { type: "name"; country: string };
export interface BorderGeometry {
  paths: [string, string][];
  anchors: Record<string, Coordinate>;
  /** Country names by id; present in the map-geometry file used for labels. */
  names?: [string, string][];
}
