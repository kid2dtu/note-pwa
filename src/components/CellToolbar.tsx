import {
  ArrowDown,
  ArrowRight,
  Check,
  CheckSquare,
  ClipboardPaste,
  Copy,
  HelpCircle,
  Palette,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { CELL_COLORS, formatFormulaNumber } from '../utils/formula';

interface CellToolbarProps {
  cellRefLabel: string;
  rowLabel: string;
  colLabel: string;
  rawValue: string;
  displayValue: string;
  isFormula: boolean;
  isError: boolean;
  colorId: string;
  hasClipboard: boolean;
  cellInputMode: 'decimal' | 'text';
  onToggleInputMode: () => void;
  onChangeValue: (val: string) => void;
  onInsertOperator: (op: string) => void;
  onInsertSnippet: (snippet: string) => void;
  onSelectColor: (colorId: string) => void;
  onStepCell: (dRow: number, dCol: number) => void;
  onEnterMultiSelect: () => void;
  onPasteHere: () => void;
  onClose: () => void;
}

const OPERATOR_KEYS = ['=', '+', '-', '*', '/', ':', '(', ')', '%'];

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
  hasClipboard,
  cellInputMode,
  onToggleInputMode,
  onChangeValue,
  onInsertOperator,
  onInsertSnippet,
  onSelectColor,
  onStepCell,
  onEnterMultiSelect,
  onPasteHere,
  onClose,
}: CellToolbarProps) {
  const [showHelp, setShowHelp] = useState(false);

  return (
    <div className="shrink-0 border-b border-teal-200 bg-teal-50/90 px-2.5 py-2 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2">
        {/* Baris 1: Alamat Sel + Input Nilai/Rumus (fx) + Navigasi Sel Cepat + Aksi */}
        <div className="flex items-center gap-1">
          <div
            className="flex h-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 px-2 text-xs font-bold text-white shadow-2xs dark:bg-teal-600"
            title={`${rowLabel} — ${colLabel}`}
          >
            {cellRefLabel}
          </div>

          <div className="relative flex min-w-0 flex-1 items-center">
            <span className="pointer-events-none absolute left-2.5 text-xs font-bold italic text-teal-700 dark:text-teal-400">
              fx
            </span>
            <input
              type="text"
              inputMode={cellInputMode}
              value={rawValue}
              onChange={(e) => onChangeValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onStepCell(1, 0);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  onClose();
                }
              }}
              placeholder="Ketik teks, angka, atau =SUM(A1:A5)"
              aria-label={`Nilai atau rumus sel ${cellRefLabel}`}
              className="h-10 w-full min-w-0 rounded-xl border border-teal-300 bg-white pl-7 pr-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-500"
            />
          </div>

          {/* Switch Keyboard Mobile: 123 (Angka) <-> ABC (Huruf) */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onToggleInputMode}
            className={`flex h-10 shrink-0 items-center justify-center rounded-xl border px-2 text-[11px] font-bold touch-manipulation ${
              cellInputMode === 'decimal'
                ? 'border-teal-600 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                : 'border-teal-200 bg-white text-teal-800 active:bg-teal-100 dark:border-slate-700 dark:bg-slate-800 dark:text-teal-300'
            }`}
            aria-label={
              cellInputMode === 'decimal'
                ? 'Keyboard angka aktif, ketuk untuk beralih ke huruf'
                : 'Keyboard huruf aktif, ketuk untuk beralih ke angka'
            }
            title={
              cellInputMode === 'decimal'
                ? 'Keyboard Angka (123) — ketuk untuk ganti ke Huruf (ABC)'
                : 'Keyboard Huruf (ABC) — ketuk untuk ganti ke Angka (123)'
            }
          >
            {cellInputMode === 'decimal' ? '123' : 'ABC'}
          </button>

          {/* Pindah cepat ke sel bawah / kanan tanpa menurunkan keyboard HP */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onStepCell(1, 0)}
            className="flex h-10 w-9 shrink-0 items-center justify-center rounded-xl border border-teal-200 bg-white text-teal-800 active:bg-teal-100 dark:border-slate-700 dark:bg-slate-800 dark:text-teal-300 touch-manipulation"
            aria-label="Pindah ke sel bawah"
            title="Pindah ke baris bawah"
          >
            <ArrowDown className="h-4 w-4" />
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onStepCell(0, 1)}
            className="flex h-10 w-9 shrink-0 items-center justify-center rounded-xl border border-teal-200 bg-white text-teal-800 active:bg-teal-100 dark:border-slate-700 dark:bg-slate-800 dark:text-teal-300 touch-manipulation"
            aria-label="Pindah ke sel kanan"
            title="Pindah ke kolom kanan"
          >
            <ArrowRight className="h-4 w-4" />
          </button>

          {hasClipboard && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onPasteHere}
              className="flex h-10 shrink-0 items-center gap-1 rounded-xl border border-sky-300 bg-sky-50 px-2 text-xs font-semibold text-sky-800 active:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300 touch-manipulation"
              aria-label="Tempel sel yang disalin"
              title="Tempel hasil salinan mulai dari sel ini"
            >
              <ClipboardPaste className="h-4 w-4" />
              <span className="hidden sm:inline">Tempel</span>
            </button>
          )}

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onEnterMultiSelect}
            className="flex h-10 w-9 shrink-0 items-center justify-center gap-1 rounded-xl border border-teal-200 bg-white text-xs font-semibold text-teal-800 active:bg-teal-100 sm:w-auto sm:px-2.5 dark:border-slate-700 dark:bg-slate-800 dark:text-teal-300 touch-manipulation"
            aria-label="Pilih beberapa sel sekaligus"
            title="Pilih banyak sel"
          >
            <CheckSquare className="h-4 w-4" />
            <span className="hidden sm:inline">Pilih</span>
          </button>

          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            className={`hidden h-10 w-9 shrink-0 items-center justify-center rounded-xl border text-xs sm:flex touch-manipulation ${
              showHelp
                ? 'border-teal-600 bg-teal-700 text-white'
                : 'border-teal-200 bg-white text-teal-700 active:bg-teal-100 dark:border-slate-700 dark:bg-slate-800 dark:text-teal-400'
            }`}
            aria-label="Panduan rumus singkat"
            title="Contoh rumus spreadsheet"
          >
            <HelpCircle className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-9 shrink-0 items-center justify-center rounded-xl border border-teal-200 bg-white text-teal-800 active:bg-teal-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 touch-manipulation"
            aria-label="Selesai mengedit sel"
            title="Selesai"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Preview hasil rumus live bila sedang mengetik rumus */}
        {isFormula && (
          <div className="flex items-center justify-between rounded-lg bg-white/80 px-2.5 py-1 text-xs dark:bg-slate-800/80">
            <span className="text-slate-500 dark:text-slate-400">Hasil rumus:</span>
            <span
              className={`font-bold ${
                isError ? 'text-red-600 dark:text-red-400' : 'text-teal-800 dark:text-teal-300'
              }`}
            >
              {displayValue}
            </span>
          </div>
        )}

        {/* Baris 2: Tombol Operator Kalkulator (= + - * / : ( ) %) + Chip Rumus Cepat */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
          <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Operator hitung">
            {OPERATOR_KEYS.map((op) => (
              <button
                key={op}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onInsertOperator(op)}
                className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg border border-teal-300 bg-white px-2 text-sm font-bold text-teal-800 shadow-2xs active:bg-teal-100 dark:border-slate-700 dark:bg-slate-800 dark:text-teal-300 dark:active:bg-slate-700 touch-manipulation"
                aria-label={`Sisipkan simbol ${op}`}
              >
                {op}
              </button>
            ))}
          </div>

          <div className="mx-1 h-5 w-px shrink-0 bg-teal-200 dark:bg-slate-700" />

          <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Rumus cepat">
            {FORMULA_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onInsertSnippet(chip.snippet)}
                className="h-8 shrink-0 rounded-lg border border-teal-200 bg-white px-2 text-[11px] font-bold text-teal-800 active:bg-teal-100 dark:border-slate-700 dark:bg-slate-800 dark:text-teal-300 touch-manipulation"
              >
                ={chip.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowHelp((v) => !v)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-teal-200 bg-white text-teal-700 sm:hidden dark:border-slate-700 dark:bg-slate-800 dark:text-teal-400"
              aria-label="Contoh rumus"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Baris 3: Palet Warna Sel */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          <Palette className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
          <span className="shrink-0 text-[11px] font-medium text-teal-900/80 dark:text-slate-400">
            Warna:
          </span>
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
                } ${selected ? 'ring-2 ring-teal-700 ring-offset-1 dark:ring-teal-400 dark:ring-offset-slate-900' : ''}`}
              >
                {selected && <Check className="h-3.5 w-3.5 text-slate-800 dark:text-white" />}
              </button>
            );
          })}
        </div>

        {/* Panduan singkat rumus */}
        {showHelp && (
          <div className="rounded-xl border border-teal-200 bg-white p-2.5 text-[11px] leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            <p className="font-semibold text-teal-800 dark:text-teal-300">Tips Cepat:</p>
            <p className="mt-0.5">
              • Rumus: <code className="rounded bg-slate-100 px-1 dark:bg-slate-700">=A1+B1</code>,{' '}
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-700">=SUM(A1:A5)</code>,{' '}
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-700">=AVERAGE(B1:B5)</code>,{' '}
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-700">=IF(A1&gt;100; &quot;OK&quot;; &quot;Belum&quot;)</code>
            </p>
            <p className="mt-0.5 text-teal-700 dark:text-teal-400">
              • Ketuk ↓ / → untuk pindah sel tanpa menutup keyboard. Tekan tahan sel (yang tidak
              sedang diketik) untuk memilih banyak sel.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export interface SelectionNumericStats {
  count: number;
  sum: number;
  avg: number;
}

interface MultiSelectToolbarProps {
  selectedCount: number;
  hasClipboard: boolean;
  numericStats: SelectionNumericStats | null;
  onSelectAll: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onClear: () => void;
  onColorAll: (colorId: string) => void;
  onExit: () => void;
}

export function MultiSelectToolbar({
  selectedCount,
  hasClipboard,
  numericStats,
  onSelectAll,
  onCopy,
  onPaste,
  onClear,
  onColorAll,
  onExit,
}: MultiSelectToolbarProps) {
  return (
    <div className="shrink-0 border-b border-sky-200 bg-sky-50 px-2.5 py-2 dark:border-sky-900 dark:bg-slate-900">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2">
        {/* Baris 1: Jumlah sel terpilih + Aksi Massal */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-8 items-center rounded-lg bg-sky-700 px-2.5 text-xs font-bold text-white dark:bg-sky-600">
              {selectedCount} sel
            </span>
            <button
              type="button"
              onClick={onSelectAll}
              className="h-8 rounded-lg border border-sky-300 bg-white px-2.5 text-xs font-semibold text-sky-900 active:bg-sky-100 dark:border-sky-800 dark:bg-slate-800 dark:text-sky-300 touch-manipulation"
            >
              Semua
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={onCopy}
              className="flex h-9 items-center gap-1 rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white active:bg-teal-800 disabled:opacity-40 dark:bg-teal-600 touch-manipulation"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Salin</span>
            </button>

            {hasClipboard && (
              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={onPaste}
                className="flex h-9 items-center gap-1 rounded-xl bg-sky-700 px-3 text-xs font-semibold text-white active:bg-sky-800 disabled:opacity-40 dark:bg-sky-600 touch-manipulation"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>Tempel</span>
              </button>
            )}

            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={onClear}
              className="flex h-9 items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-2.5 text-xs font-semibold text-red-700 active:bg-red-100 disabled:opacity-40 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300 touch-manipulation"
              title="Hapus isi semua sel yang dipilih"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Hapus</span>
            </button>

            <button
              type="button"
              onClick={onExit}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-200 bg-white text-slate-600 active:bg-sky-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 touch-manipulation"
              aria-label="Keluar dari mode pilih banyak"
              title="Selesai memilih"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Ringkasan hitung otomatis bila memilih >= 2 sel berisi angka */}
        {numericStats && numericStats.count >= 2 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg bg-white/85 px-2.5 py-1 text-xs dark:bg-slate-800/80">
            <span className="text-slate-500 dark:text-slate-400">
              Angka ({numericStats.count}):
            </span>
            <span className="font-bold text-teal-800 dark:text-teal-300">
              Total {formatFormulaNumber(numericStats.sum)}
            </span>
            <span className="font-semibold text-sky-800 dark:text-sky-300">
              Rata-rata {formatFormulaNumber(numericStats.avg)}
            </span>
          </div>
        )}

        {/* Baris 2: Warnai semua sel terpilih */}
        <div className="flex items-center justify-between gap-2 overflow-x-auto pb-0.5 no-scrollbar">
          <div
            className="flex shrink-0 items-center gap-1.5"
            role="group"
            aria-label="Warnai sel terpilih"
          >
            <Palette className="h-3.5 w-3.5 shrink-0 text-sky-700 dark:text-sky-400" />
            <span className="text-[11px] font-medium text-sky-900 dark:text-sky-300">Warna:</span>
            {CELL_COLORS.map((preset) => (
              <button
                key={preset.id || 'none'}
                type="button"
                disabled={selectedCount === 0}
                onClick={() => onColorAll(preset.id)}
                title={`Warnai terpilih: ${preset.label}`}
                aria-label={`Warnai terpilih: ${preset.label}`}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-transform active:scale-95 disabled:opacity-40 touch-manipulation ${preset.swatchClass}`}
              />
            ))}
          </div>
          <span className="hidden text-[11px] text-sky-700 dark:text-sky-400 sm:inline">
            Ketuk sel untuk tambah/batal · Shift+Klik rentang
          </span>
        </div>
      </div>
    </div>
  );
}
