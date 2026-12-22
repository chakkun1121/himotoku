// From emakimono/src/pages/split/types.ts via scripts/sync-print.mjs
export type AppMode = "print" | "worksheet";
/** b4 / b5 は JIS、isoB4 / isoB5 は ISO（海外の B 判） */
export type FixedPaperSize =
  | "a3"
  | "a4"
  | "b4"
  | "b5"
  | "isoB4"
  | "isoB5"
  | "letter"
  | "legal"
  | "tabloid";
export type PaperSize = FixedPaperSize | "custom";
export type PaperOrientation = "landscape" | "portrait";
export type PrintMode = "fit" | "real";
export type WsColorMode = "color" | "mono";
export type WsMemoStyle = "blank" | "dots";
