import type { ImageSource, SliceGrid } from './print-grid'
export { getSliceCell, type SliceGrid, type SliceCell } from './print-grid'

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
