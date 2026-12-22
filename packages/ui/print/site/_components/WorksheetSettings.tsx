// From emakimono/src/pages/split/_components/WorksheetSettings.tsx via scripts/sync-print.mjs
import type { WsColorMode, WsMemoStyle } from "../types";
import { useSplitMessages } from "../messages";
import { CONFIG } from "../constants";
import { fromMm, useUnit } from "../_utils/units";
import PaperSizeSelector, { type PaperSizeProps } from "./PaperSizeSelector";

type WorksheetSettingsProps = {
  paper: PaperSizeProps;
  memoHeightMm: number;
  wsColorMode: WsColorMode;
  onWsColorModeChange: (mode: WsColorMode) => void;
  wsBrightness: number;
  onWsBrightnessChange: (val: number) => void;
  wsContrast: number;
  onWsContrastChange: (val: number) => void;
  wsOpacity: number;
  onWsOpacityChange: (val: number) => void;
  wsMemoStyle: WsMemoStyle;
  onWsMemoStyleChange: (style: WsMemoStyle) => void;
};

export default function WorksheetSettings({
  paper,
  memoHeightMm,
  wsColorMode,
  onWsColorModeChange,
  wsBrightness,
  onWsBrightnessChange,
  wsContrast,
  onWsContrastChange,
  wsOpacity,
  onWsOpacityChange,
  wsMemoStyle,
  onWsMemoStyleChange,
}: WorksheetSettingsProps) {
  const t = useSplitMessages();
  const unit = useUnit();
  return (
    <div className="mb-6 p-4 border border-washi-border bg-white/40 rounded space-y-5">
      <p className="text-xs text-sumi-light leading-relaxed font-semibold">
        {/* mm の小数は1桁まで（US Letter は 57.95mm） */}
        {t.wsFixed(
          fromMm(CONFIG.worksheetImageHeightMm, unit),
          fromMm(Math.round(memoHeightMm * 10) / 10, unit),
          unit,
        )}
      </p>

      <PaperSizeSelector {...paper} />

      <div>
        <label className="block text-sm font-bold mb-2">{t.wsImage}</label>
        <div className="flex space-x-6">
          <label className="flex items-center cursor-pointer text-sm">
            <input
              type="radio"
              name="wsColor"
              checked={wsColorMode === "color"}
              onChange={() => onWsColorModeChange("color")}
              className="mr-2 w-4 h-4 accent-enji"
            />
            {t.wsColor}
          </label>
          <label className="flex items-center cursor-pointer text-sm">
            <input
              type="radio"
              name="wsColor"
              checked={wsColorMode === "mono"}
              onChange={() => onWsColorModeChange("mono")}
              className="mr-2 w-4 h-4 accent-enji"
            />
            {t.wsMono}
          </label>
        </div>
      </div>

      <div className="space-y-4 border-t border-washi-border/40 pt-3">
        <p className="text-xs font-bold text-sumi">
          {t.wsTone}
        </p>

        <div>
          <div className="flex justify-between mb-1">
            <label className="text-xs text-sumi-light">{t.wsBrightness}</label>
            <span className="text-xs font-mono font-bold text-enji">
              {wsBrightness === 1.0
                ? t.wsStandard
                : `${Math.round(wsBrightness * 100)}%`}
            </span>
          </div>
          <input
            type="range"
            min="0.5"
            max="1.5"
            step="0.05"
            value={wsBrightness}
            onChange={e =>
              onWsBrightnessChange(parseFloat(e.currentTarget.value))
            }
            className="w-full accent-enji"
          />
        </div>

        <div>
          <div className="flex justify-between mb-1">
            <label className="text-xs text-sumi-light">
              {t.wsContrast}
            </label>
            <span className="text-xs font-mono font-bold text-enji">
              {wsContrast === 1.0 ? t.wsStandard : `${Math.round(wsContrast * 100)}%`}
            </span>
          </div>
          <input
            type="range"
            min="0.2"
            max="2.5"
            step="0.05"
            value={wsContrast}
            onChange={e =>
              onWsContrastChange(parseFloat(e.currentTarget.value))
            }
            className="w-full accent-enji"
          />
        </div>

        <div className="bg-white/60 p-2.5 border border-dashed border-washi-border rounded">
          <div className="flex justify-between mb-1">
            <label className="text-xs font-bold text-sumi flex items-center">
              {t.wsOpacity}
            </label>
            <span className="text-xs font-mono font-bold text-enji">
              {Math.round(wsOpacity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min="0.1"
            max="1.0"
            step="0.05"
            value={wsOpacity}
            onChange={e => onWsOpacityChange(parseFloat(e.currentTarget.value))}
            className="w-full accent-enji"
          />
          <p className="text-[10px] text-sumi-light mt-1 leading-relaxed">
            {t.wsOpacityTip}
          </p>
        </div>
      </div>

      <div>
        <label className="block text-sm font-bold mb-2">
          {t.wsMemo}
        </label>
        <div className="flex space-x-6">
          <label className="flex items-center cursor-pointer text-sm">
            <input
              type="radio"
              name="wsMemo"
              checked={wsMemoStyle === "blank"}
              onChange={() => onWsMemoStyleChange("blank")}
              className="mr-2 w-4 h-4 accent-enji"
            />
            {t.wsMemoBlank}
          </label>
          <label className="flex items-center cursor-pointer text-sm">
            <input
              type="radio"
              name="wsMemo"
              checked={wsMemoStyle === "dots"}
              onChange={() => onWsMemoStyleChange("dots")}
              className="mr-2 w-4 h-4 accent-enji"
            />
            {t.wsMemoDots(fromMm(CONFIG.worksheetDotGapMm, unit), unit)}
          </label>
        </div>
      </div>
    </div>
  );
}
