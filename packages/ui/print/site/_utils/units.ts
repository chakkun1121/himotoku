// From emakimono/src/pages/split/_utils/units.ts via scripts/sync-print.mjs
import { createContext, useContext } from "react";

/** 画面に表示・入力する単位。内部の値と PDF は常に mm。切り替えは英語版だけ */
export type Unit = "mm" | "in";

const MM_PER_INCH = 25.4;
const round2 = (v: number) => Math.round(v * 100) / 100;

export const fromMm = (mm: number, unit: Unit) =>
  round2(unit === "mm" ? mm : mm / MM_PER_INCH);

export const toMm = (value: number, unit: Unit) =>
  unit === "mm" ? value : round2(value * MM_PER_INCH);

/** 段の高さのように桁をそろえて出すもの */
export const fixedFromMm = (mm: number, unit: Unit) =>
  unit === "mm" ? mm.toFixed(1) : (mm / MM_PER_INCH).toFixed(2);

export const UnitContext = createContext<Unit>("mm");
export const useUnit = () => useContext(UnitContext);
