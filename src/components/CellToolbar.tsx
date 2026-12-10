import { Check, HelpCircle, Palette, X } from 'lucide-react';
import { useState } from 'react';
import { CELL_COLORS } from '../utils/formula';

interface CellToolbarProps {
  cellRefLabel: string;
  rowLabel: string;
  colLabel: string;
  rawValue: string;
  displayValue: string;
  isFormula: boolean;
  isError: boolean;
  colorId: string;
  onChangeValue: (val: string) => void;
  onInsertSnippet: (snippet: string) => void;
  onSelectColor: (colorId: string) => void;
  onClose: () => void;
}

const FORMULA_CHIPS = [
  { label: 'SUM', snippet: '=SUM(' },
  { label: 'AVG', snippet: '=AVERAGE(' },
  { label: 'MIN', snippet: '=MIN(' },
  { label: 'MAX', snippet: '=MAX(' },
  { label: 'COUNT', snippet: '=COUNT(' },
  { label: 'IF', snippet: '=IF(' },
];

export function CellToolbar({
  cellRefLabel,
  rowLabel,
  colLabel,
  rawValue,
  displayValue,
  isFormula,
  isError,
  colorId,
  onChangeValue,
  onInsertSnippet,
  onSelectColor,
  onClose,
}: CellToolbarProps) {
  const [showHelp, setShowHelp] = useState(false);

  return (
    <div className="shrink-0 border-b border-teal-200 bg-teal-50/80 px-2.5 py-2 backdrop-blur-xs">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2">
        {/* Baris 1: Alamat Sel + Input Nilai/Rumus (fx) + Tombol Selesai */}
        <div className="flex items-center gap-1.5">
          <div
            className="flex h-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 px-2.5 text-xs font-bold text-white shadow-2xs"
            title={`${rowLabel} — ${colLabel}`}
          >
            {cellRefLabel}
          </div>

          <div className="relative flex flex-1 items-center">
            <span className="pointer-events-none absolute left-2.5 text-xs font-bold italic text-teal-700">
              fx
            </span>
            <input
              type="text"
              value={rawValue}
              onChange={(e) => onChangeValue(e.target.value)}
              placeholder="Ketik teks, angka, atau =SUM(A1:A5)"
              aria-label={`Nilai atau rumus sel ${cellRefLabel}`}
              className="h-10 w-full rounded-xl border border-teal-300 bg-white pl-8 pr-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            className={`flex h-10 w-9 shrink-0 items-center justify-center rounded-xl border text-xs touch-manipulation ${
              showHelp
                ? 'border-teal-600 bg-teal-700 text-white'
                : 'border-teal-200 bg-white text-teal-700 active:bg-teal-100'
            }`}
            aria-label="Panduan rumus singkat"
            title="Contoh rumus spreadsheet"
          >
            <HelpCircle className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white border border-teal-200 text-teal-800 active:bg-teal-100 touch-manipulation"
            aria-label="Selesai mengedit sel"
            title="Selesai"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Preview hasil rumus live bila sedang mengetik rumus */}
        {isFormula && (
          <div className="flex items-center justify-between rounded-lg bg-white/80 px-2.5 py-1 text-xs">
            <span className="text-slate-500">Hasil rumus:</span>
            <span className={`font-bold ${isError ? 'text-red-600' : 'text-teal-800'}`}>
              {displayValue}
            </span>
          </div>
        )}

        {/* Baris 2: Palet Warna Sel & Chip Rumus Cepat (bisa di-scroll horizontal dengan jempol) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
          <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label="Warna sel">
            <Palette className="h-3.5 w-3.5 shrink-0 text-teal-700" />
            {CELL_COLORS.map((preset) => {
              const selected = colorId === preset.id;
              return (
                <button
                  key={preset.id || 'none'}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onSelectColor(preset.id)}
                  title={`Warna ${preset.label}`}
                  aria-label={`Warna ${preset.label}`}
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-transform active:scale-95 touch-manipulation ${
                    preset.swatchClass
                  } ${selected ? 'ring-2 ring-teal-700 ring-offset-1' : ''}`}
                >
                  {selected && <Check className="h-3.5 w-3.5 text-slate-800" />}
                </button>
              );
            })}
          </div>

          <div className="h-5 w-px shrink-0 bg-teal-200" />

          <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Rumus cepat">
            {FORMULA_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onInsertSnippet(chip.snippet)}
                className="h-7 shrink-0 rounded-lg border border-teal-200 bg-white px-2 text-[11px] font-bold text-teal-800 active:bg-teal-100 touch-manipulation"
              >
                ={chip.label}
              </button>
            ))}
          </div>
        </div>

        {/* Panduan singkat rumus saat ikon ? diketuk */}
        {showHelp && (
          <div className="rounded-xl border border-teal-200 bg-white p-2.5 text-[11px] leading-relaxed text-slate-600">
            <p className="font-semibold text-teal-800">Contoh Rumus Spreadsheet:</p>
            <p className="mt-0.5">
              • <code className="rounded bg-slate-100 px-1">=A1+B1</code> atau{' '}
              <code className="rounded bg-slate-100 px-1">=A1*B1</code> (hitung biasa)
            </p>
            <p>
              • <code className="rounded bg-slate-100 px-1">=SUM(A1:A5)</code> (jumlahkan rentang)
            </p>
            <p>
              • <code className="rounded bg-slate-100 px-1">=AVERAGE(B1:B5)</code>,{' '}
              <code className="rounded bg-slate-100 px-1">=MIN(A1:C1)</code>,{' '}
              <code className="rounded bg-slate-100 px-1">=MAX(A1:C1)</code>,{' '}
              <code className="rounded bg-slate-100 px-1">=COUNT(A1:A5)</code>
            </p>
            <p>
              • <code className="rounded bg-slate-100 px-1">=IF(A1&gt;100; &quot;OK&quot;; &quot;Kurang&quot;)</code>
            </p>
            <p className="mt-1 text-teal-700">
              Tips: Saat menulis rumus di akhiri <code>(</code> atau <code>+</code>, ketuk sel
              lain untuk menyisipkan kodenya otomatis!
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
