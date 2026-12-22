// From emakimono/src/pages/split/_components/PrintSettings.tsx via scripts/sync-print.mjs
import { Choice } from '../../choice'
import type { PaperOrientation, PrintMode } from "../types";
import { fixedFromMm, useUnit } from "../_utils/units";
import LengthInput from "./LengthInput";
import { useSplitMessages } from "../messages";
import PaperSizeSelector, { type PaperSizeProps } from "./PaperSizeSelector";

type PrintSettingsProps = {
  paper: PaperSizeProps;
  paperOrientation: PaperOrientation;
  onPaperOrientationChange: (orientation: PaperOrientation) => void;
  rows: number;
  onRowsChange: (rows: number) => void;
  currentRowHeightMm: number;
  printMode: PrintMode;
  onPrintModeChange: (mode: PrintMode) => void;
  realHeightMm: number;
  onRealHeightMmChange: (val: number) => void;
  calibration: React.ReactNode;
  scaleOffset: number;
  onScaleOffsetChange: (val: number) => void;
  applyFilter: boolean;
  onApplyFilterChange: (val: boolean) => void;
  brightness: number;
  onBrightnessChange: (val: number) => void;
  contrast: number;
  onContrastChange: (val: number) => void;
  saturate: number;
  onSaturateChange: (val: number) => void;
};

export default function PrintSettings({
  paper,
  paperOrientation,
  onPaperOrientationChange,
  rows,
  onRowsChange,
  currentRowHeightMm,
  printMode,
  onPrintModeChange,
  realHeightMm,
  onRealHeightMmChange,
  calibration,
  scaleOffset,
  onScaleOffsetChange,
  applyFilter,
  onApplyFilterChange,
  brightness,
  onBrightnessChange,
  contrast,
  onContrastChange,
  saturate,
  onSaturateChange,
}: PrintSettingsProps) {
  const t = useSplitMessages();
  const unit = useUnit();
  return (
    <div className="mb-6 space-y-4">
      <PaperSizeSelector {...paper} />

      {/* カスタムは幅と高さがそのまま向きになるので、向きの選択は出さない */}
      {paper.paperSize !== "custom" && (
        <div>
          <label className="block font-bold mb-2">{t.orientation}</label>
          <Choice><select
            value={paperOrientation}
            onChange={e =>
              onPaperOrientationChange(e.currentTarget.value as PaperOrientation)
            }
            className="w-full p-3 border border-washi-border rounded bg-white text-sumi focus:outline-none focus:border-enji transition-colors">
            <option value="landscape">{t.landscape}</option>
            <option value="portrait">{t.portrait}</option>
          </select></Choice>
        </div>
      )}

      <div>
        <label className="block font-bold mb-2">{t.rows}</label>
        <p className="text-sm text-sumi-light mb-2 leading-relaxed">
          {t.rowsHelp}
        </p>
        <Choice><select
          value={rows}
          onChange={e => onRowsChange(parseInt(e.currentTarget.value, 10))}
          className="w-full p-3 border border-washi-border rounded bg-white text-sumi focus:outline-none focus:border-enji transition-colors">
          <option value={1}>{t.rowsOption(1)}</option>
          <option value={2}>{t.rowsOption(2)}</option>
          <option value={3}>{t.rowsOption(3)}</option>
          <option value={4}>{t.rowsOption(4)}</option>
          <option value={5}>{t.rowsOption(5)}</option>
        </select></Choice>
        <p className="text-xs text-enji mt-1 font-semibold">
          {t.rowHeight(fixedFromMm(currentRowHeightMm, unit), unit)}
        </p>
      </div>

      <div className="mb-6 border-t border-washi-border pt-4">
        <label className="block font-bold mb-2">{t.sizeMode}</label>
        <div className="flex space-x-6 mb-3">
          <label className="flex items-center cursor-pointer text-sm font-medium">
            <input
              type="radio"
              name="printMode"
              checked={printMode === "fit"}
              onChange={() => onPrintModeChange("fit")}
              className="mr-2 w-4 h-4 accent-enji"
            />
            {t.sizeFit}
          </label>
          <label className="flex items-center cursor-pointer text-sm font-medium">
            <input
              type="radio"
              name="printMode"
              checked={printMode === "real"}
              onChange={() => onPrintModeChange("real")}
              className="mr-2 w-4 h-4 accent-enji"
            />
            {t.sizeReal}
          </label>
        </div>

        {printMode === "fit" && calibration}
        {printMode === "real" && (
          <div className="p-4 border border-washi-border bg-white/40 rounded space-y-4">
            <div>
              <label className="block text-sm font-bold mb-1">
                {t.realHeight(unit)}
              </label>
              <LengthInput
                valueMm={realHeightMm}
                onChangeMm={onRealHeightMmChange}
                minMm={1}
                className="w-full p-2 border border-washi-border rounded bg-white text-sumi focus:outline-none focus:border-enji"
              />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <label className="text-sm font-bold">{t.scaleOffset}</label>
                <span className="text-sm font-mono font-bold text-enji">
                  {scaleOffset}%
                </span>
              </div>
              <span className="vertical-control slider"><input
                type="range"
                min="50"
                max="150"
                step="1"
                value={scaleOffset}
                onChange={e =>
                  onScaleOffsetChange(parseInt(e.currentTarget.value, 10))
                }
                className="w-full accent-enji"
              /></span>
              {calibration}
            </div>
          </div>
        )}
      </div>

      <div className="mb-6">
        <label className="flex items-center font-bold cursor-pointer">
          <input
            type="checkbox"
            checked={applyFilter}
            onChange={e => onApplyFilterChange(e.currentTarget.checked)}
            className="mr-2 w-5 h-5 accent-enji"
          />
          {t.applyFilter}
        </label>

        {applyFilter && (
          <div className="mt-4 space-y-4">
            <div>
              <div className="flex justify-between mb-1">
                <label className="text-sm font-bold">{t.brightness}</label>
                <span className="text-sm">{brightness.toFixed(2)}</span>
              </div>
              <span className="vertical-control slider"><input
                type="range"
                min="0.5"
                max="1.5"
                step="0.01"
                value={brightness}
                onChange={e =>
                  onBrightnessChange(parseFloat(e.currentTarget.value))
                }
                className="w-full accent-enji"
              /></span>
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <label className="text-sm font-bold">{t.contrast}</label>
                <span className="text-sm">{contrast.toFixed(2)}</span>
              </div>
              <span className="vertical-control slider"><input
                type="range"
                min="0.5"
                max="2.0"
                step="0.01"
                value={contrast}
                onChange={e =>
                  onContrastChange(parseFloat(e.currentTarget.value))
                }
                className="w-full accent-enji"
              /></span>
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <label className="text-sm font-bold">{t.saturate}</label>
                <span className="text-sm">{saturate.toFixed(2)}</span>
              </div>
              <span className="vertical-control slider"><input
                type="range"
                min="0"
                max="2.0"
                step="0.01"
                value={saturate}
                onChange={e =>
                  onSaturateChange(parseFloat(e.currentTarget.value))
                }
                className="w-full accent-enji"
              /></span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
