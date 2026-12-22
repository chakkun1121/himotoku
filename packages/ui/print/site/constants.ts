// From emakimono/src/pages/split/constants.ts via scripts/sync-print.mjs
type Locale = "ja" | "en";
import type { FixedPaperSize, PaperOrientation, PaperSize } from "./types";



export const CONFIG = {
  defaultPaperSize: "a4" as PaperSize,
  // 英語版の初期値は mm と A4。次の地域だけ変える
  inchRegions: ["US"],
  letterRegions: ["US", "CA"],
  // カスタムサイズの1辺の範囲。上限は 300dpi のタイル出力で canvas の限界を超えないように
  customPaperMinMm: 50,
  customPaperMaxMm: 1200,
  defaultCustomPaper: { w: 210, h: 297 },
  worksheetDotGapMm: 5,
  worksheetImageHeightMm: 100,
  defaultPaperOrientation: "landscape" as PaperOrientation,
  defaultRows: 1,
  defaultOverlapMm: 5,
  defaultFilter: {
    brightness: 1.05,
    contrast: 1.2,
    saturate: 1.3,
  },
  previewWidthPx: 300,
  tileOutputDpi: 300,
  paperDimensions: {
    a3: { w: 297, h: 420 },
    a4: { w: 210, h: 297 },
    b4: { w: 257, h: 364 },
    b5: { w: 182, h: 257 },
    isoB4: { w: 250, h: 353 },
    isoB5: { w: 176, h: 250 },
    letter: { w: 215.9, h: 279.4 },
    legal: { w: 215.9, h: 355.6 },
    tabloid: { w: 279.4, h: 431.8 },
  } as Record<FixedPaperSize, { w: number; h: number }>,
  // 用紙の選択肢（この順に表示）。B 判は日本語が JIS、英語が ISO で、寸法が違うので明記する
  paperChoices: {
    ja: [
      ["a4", "A4 (210 × 297mm)"],
      ["a3", "A3 (297 × 420mm)"],
      ["b4", "B4 (JIS) (257 × 364mm)"],
      ["b5", "B5 (JIS) (182 × 257mm)"],
    ],
    // 英語は名前だけ。寸法は選んでいる単位で後ろに付ける（SplitApp）
    en: [
      ["a4", "A4"],
      ["a3", "A3"],
      ["letter", "US Letter"],
      ["legal", "US Legal"],
      ["tabloid", "Tabloid"],
      ["isoB4", "B4 (ISO)"],
      ["isoB5", "B5 (ISO)"],
    ],
  } as Record<Locale, [FixedPaperSize, string][]>,
};
