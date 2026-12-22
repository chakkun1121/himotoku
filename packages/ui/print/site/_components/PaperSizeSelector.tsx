// From emakimono/src/pages/split/_components/PaperSizeSelector.tsx via scripts/sync-print.mjs
import { Choice } from '../../choice'
import type { PaperSize } from "../types";
import { useSplitMessages } from "../messages";
import { CONFIG } from "../constants";
import { fromMm, useUnit } from "../_utils/units";
import LengthInput from "./LengthInput";

export type PaperSizeProps = {
  paperChoices: [PaperSize, string][];
  paperSize: PaperSize;
  onPaperSizeChange: (size: PaperSize) => void;
  customWidthMm: number;
  onCustomWidthChange: (mm: number) => void;
  customHeightMm: number;
  onCustomHeightChange: (mm: number) => void;
  onCustomSizeBlur: () => void;
};

/** 用紙サイズの選択（通常印刷とワークシートで共通）。カスタムのときは幅と高さを入力する */
export default function PaperSizeSelector({
  paperChoices,
  paperSize,
  onPaperSizeChange,
  customWidthMm,
  onCustomWidthChange,
  customHeightMm,
  onCustomHeightChange,
  onCustomSizeBlur,
}: PaperSizeProps) {
  const t = useSplitMessages();
  const unit = useUnit();
  return (
    <>
      <div>
        <label className="block font-bold mb-2">{t.paperSize}</label>
        <Choice><select
          value={paperSize}
          onChange={e => onPaperSizeChange(e.currentTarget.value as PaperSize)}
          className="w-full p-3 border border-washi-border rounded bg-white text-sumi focus:outline-none focus:border-enji transition-colors">
          {paperChoices.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
          <option value="custom">{t.customSize}</option>
        </select></Choice>
      </div>

      {paperSize === "custom" && (
        // 入力した幅と高さがそのまま向きになる
        <div>
          <div className="flex gap-4">
            {(
              [
                [t.customWidth(unit), customWidthMm, onCustomWidthChange],
                [t.customHeight(unit), customHeightMm, onCustomHeightChange],
              ] as const
            ).map(([label, value, onChange]) => (
              <label key={label} className="flex-1 text-sm font-bold">
                {label}
                <LengthInput
                  valueMm={value}
                  onChangeMm={onChange}
                  minMm={CONFIG.customPaperMinMm}
                  maxMm={CONFIG.customPaperMaxMm}
                  onBlur={onCustomSizeBlur}
                  className="mt-1 w-full p-3 border border-washi-border rounded bg-white text-sumi font-normal focus:outline-none focus:border-enji"
                />
              </label>
            ))}
          </div>
          <p className="text-xs text-sumi-light mt-2 leading-relaxed">
            {t.customHint(
              fromMm(CONFIG.customPaperMinMm, unit),
              fromMm(CONFIG.customPaperMaxMm, unit),
              unit,
            )}
          </p>
        </div>
      )}
    </>
  );
}
