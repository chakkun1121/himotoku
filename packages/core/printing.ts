// Shared pure part of emakimono/src/pages/split/_utils/slicing.ts.
type ImageSource = { width: number, height: number }
/**
 * 画像を「横方向（巻物の幅）」と「縦方向（画像の高さが用紙1段の高さを超える場合）」の
 * 2軸でスライスするためのグリッド情報。
 *
 * のりしろ（overlapMm）は縦横で共通の値を使う。
 * - 横方向: 各列は sliceWidthPx（= (用紙幅 - のりしろ) / scale）間隔で並ぶが、
 *   実際に描画する幅は fullPageWidthPx（= 用紙幅 / scale）まであるため、
 *   隣り合う列同士が overlapMm 分だけ重複して描画される（＝のりしろ）。
 * - 縦方向も同じ考え方で、画像の高さが currentRowHeightMm を超える場合にのみ
 *   複数バンドに分割し、同様に overlapMm 分だけ重複させる。
 */
export type SliceGrid = {
  totalSlicesX: number;
  totalSlicesY: number;
  sliceWidthPx: number;
  sliceHeightPx: number;
  fullPageWidthPx: number;
  fullBandHeightPx: number;
  totalCells: number;
  totalPages: number;
  totalSlots: number;
  isVerticalSplit: boolean;
};

export type SliceCell = {
  colOrderIdx: number;
  rowBandIdx: number;
  sX: number;
  sY: number;
  sW: number;
  sH: number;
  isLastBandInColumn: boolean;
};

type ComputeGridParams = {
  source: ImageSource | null;
  currentPdfW: number;
  currentRowHeightMm: number;
  currentScale: number;
  overlapMm: number;
  effectiveRows: number;
};

const EPSILON_MM = 0.01;

// 1枚ごとに進む幅・高さの下限。これを下回ると分割数が膨大になりページが固まる
const MIN_STEP_MM = 1;

export function isOverlapTooLarge(
  pageWidthMm: number,
  rowHeightMm: number,
  overlapMm: number,
): boolean {
  return Math.min(pageWidthMm, rowHeightMm) - overlapMm < MIN_STEP_MM;
}

export function computeSliceGrid({
  source,
  currentPdfW,
  currentRowHeightMm,
  currentScale,
  overlapMm,
  effectiveRows,
}: ComputeGridParams): SliceGrid {
  const rows = Math.max(1, effectiveRows);

  if (
    !source ||
    !currentScale ||
    currentScale <= 0 ||
    isOverlapTooLarge(currentPdfW, currentRowHeightMm, overlapMm)
  ) {
    return {
      totalSlicesX: 0,
      totalSlicesY: 1,
      sliceWidthPx: 0,
      sliceHeightPx: 0,
      fullPageWidthPx: 0,
      fullBandHeightPx: 0,
      totalCells: 0,
      totalPages: 1,
      totalSlots: rows,
      isVerticalSplit: false,
    };
  }

  // --- 横方向（幅） ---
  const fullPageWidthPx = currentPdfW / currentScale;
  const effectiveWMm = currentPdfW - overlapMm;
  const sliceWidthPx = effectiveWMm / currentScale;
  const totalSlicesX = Math.max(1, Math.ceil(source.width / sliceWidthPx));

  // --- 縦方向（高さ） ---
  const fullBandHeightPx = currentRowHeightMm / currentScale;
  const drawFullHmm = source.height * currentScale;
  const isVerticalSplit = drawFullHmm > currentRowHeightMm + EPSILON_MM;

  const effectiveHMm = currentRowHeightMm - overlapMm;
  const sliceHeightPx = isVerticalSplit
    ? effectiveHMm / currentScale
    : source.height || 1;
  const totalSlicesY = isVerticalSplit
    ? Math.max(1, Math.ceil(source.height / sliceHeightPx))
    : 1;

  const totalCells = totalSlicesX * totalSlicesY;
  const totalPages = Math.max(1, Math.ceil(totalCells / rows));
  const totalSlots = totalPages * rows;

  return {
    totalSlicesX,
    totalSlicesY,
    sliceWidthPx,
    sliceHeightPx,
    fullPageWidthPx,
    fullBandHeightPx,
    totalCells,
    totalPages,
    totalSlots,
    isVerticalSplit,
  };
}

/**
 * スロット番号（0-indexed, 巻頭側が最後になる「後ろ揃え」順）から、
 * そのスロットに描画すべき画像上の矩形（sX, sY, sW, sH）を求める。
 *
 * 巻物は右から左に読むため、横方向は列を右（j = totalSlicesX-1）から左（j = 0）の
 * 順に処理する。1つの列の中では、縦バンドを上（0）から下（totalSlicesY-1）の順に処理し、
 * その列の全バンドを描き終えてから次の列へ進む。
 */
export function getSliceCell(
  grid: SliceGrid,
  source: ImageSource,
  slotIndex: number,
): SliceCell | null {
  if (slotIndex < 0 || slotIndex >= grid.totalCells) return null;

  const colOrderIdx = Math.floor(slotIndex / grid.totalSlicesY);
  const rowBandIdx = slotIndex % grid.totalSlicesY;
  const j = grid.totalSlicesX - 1 - colOrderIdx;
  const sX = j * grid.sliceWidthPx;
  if (sX >= source.width) return null;

  const sY = rowBandIdx * grid.sliceHeightPx;
  if (sY >= source.height) return null;

  const sW = Math.min(grid.fullPageWidthPx, source.width - sX);
  const sH = Math.min(grid.fullBandHeightPx, source.height - sY);
  if (sW <= 0 || sH <= 0) return null;

  return {
    colOrderIdx,
    rowBandIdx,
    sX,
    sY,
    sW,
    sH,
    isLastBandInColumn: rowBandIdx === grid.totalSlicesY - 1,
  };
}
