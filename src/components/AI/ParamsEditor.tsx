import React from 'react';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/aiTabs';
import type { StrategyParams } from '../../types/stock';

type MessageKey = keyof typeof messages.tr;

interface Field {
  key: keyof StrategyParams;
  label: MessageKey;
  help: MessageKey;
  step: number;
  min: number;
  max: number;
}

const FIELDS: Field[] = [
  { key: 'entryScore', label: 'paramEntryScore', help: 'paramEntryScoreHelp', step: 5, min: 5, max: 95 },
  { key: 'exitScore', label: 'paramExitScore', help: 'paramExitScoreHelp', step: 5, min: -90, max: 30 },
  { key: 'stopAtr', label: 'paramStopAtr', help: 'paramStopAtrHelp', step: 0.5, min: 0.5, max: 8 },
  { key: 'trailAtr', label: 'paramTrailAtr', help: 'paramTrailAtrHelp', step: 0.5, min: 0, max: 10 },
  { key: 'targetAtr', label: 'paramTargetAtr', help: 'paramTargetAtrHelp', step: 0.5, min: 0, max: 20 },
  { key: 'riskPerTradePct', label: 'paramRiskPerTradePct', help: 'paramRiskPerTradePctHelp', step: 0.25, min: 0.1, max: 10 },
  { key: 'maxPositionPct', label: 'paramMaxPositionPct', help: 'paramMaxPositionPctHelp', step: 5, min: 1, max: 100 },
  { key: 'commissionPct', label: 'paramCommissionPct', help: 'paramCommissionPctHelp', step: 0.05, min: 0, max: 2 },
  { key: 'slippagePct', label: 'paramSlippagePct', help: 'paramSlippagePctHelp', step: 0.05, min: 0, max: 2 },
];

/** `language` is kept for compatibility; the text follows the app language. */
export const ParamsEditor: React.FC<{
  value: StrategyParams;
  onChange: (next: StrategyParams) => void;
  language: 'tr' | 'en';
  onReset?: () => void;
}> = ({ value, onChange, language: _language, onReset }) => {
  const t = useT(messages);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {FIELDS.map((f) => (
          <label key={f.key} className="bg-[#0c1018] rounded-xl px-3 py-2 flex flex-col gap-1" title={t(f.help)}>
            <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{t(f.label)}</span>
            <input
              type="number"
              inputMode="decimal"
              step={f.step}
              min={f.min}
              max={f.max}
              value={value[f.key]}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) onChange({ ...value, [f.key]: n });
              }}
              className="bg-transparent text-white font-mono font-black text-sm w-full"
            />
            <span className="text-[10px] text-slate-500 leading-tight">{t(f.help)}</span>
          </label>
        ))}
      </div>
      {onReset && (
        <button type="button" onClick={onReset} className="self-start text-[11px] font-bold text-slate-400 hover:text-white">
          {t('resetDefaults')}
        </button>
      )}
    </div>
  );
};
