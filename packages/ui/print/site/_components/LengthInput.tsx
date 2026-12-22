// From emakimono/src/pages/split/_components/LengthInput.tsx via scripts/sync-print.mjs
import { useState } from "react";
import { fromMm, toMm, useUnit } from "../_utils/units";

type LengthInputProps = {
  valueMm: number;
  onChangeMm: (mm: number) => void;
  minMm: number;
  maxMm?: number;
  onBlur?: () => void;
  className: string;
};

/** mm の値を、選んでいる単位で入力する欄 */
export default function LengthInput({
  valueMm,
  onChangeMm,
  minMm,
  maxMm,
  onBlur,
  className,
}: LengthInputProps) {
  const unit = useUnit();
  // 入力途中の文字（"8." など）を保つ。欄を離れたら値の表示に戻す
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <span className="vertical-control length"><input
      type="number"
      step="any"
      value={draft ?? String(fromMm(valueMm, unit))}
      min={fromMm(minMm, unit)}
      max={maxMm === undefined ? undefined : fromMm(maxMm, unit)}
      onChange={e => {
        setDraft(e.currentTarget.value);
        onChangeMm(toMm(parseFloat(e.currentTarget.value) || 0, unit));
      }}
      onBlur={() => {
        setDraft(null);
        onBlur?.();
      }}
      className={className}
    /></span>
  );
}
