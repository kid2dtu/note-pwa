import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  buildMonthGrid,
  formatMonthYear,
  getTodayDateStr,
  HARI_PENDEK,
  parseDateStr,
} from '../utils/date';

interface DatePickerModalProps {
  open: boolean;
  activeDate: string;
  filledDates: Set<string>;
  onSelectDate: (dateStr: string) => void;
  onClose: () => void;
}

export function DatePickerModal({
  open,
  activeDate,
  filledDates,
  onSelectDate,
  onClose,
}: DatePickerModalProps) {
  const activeDt = parseDateStr(activeDate);
  const [viewYear, setViewYear] = useState(activeDt.getFullYear());
  const [viewMonth, setViewMonth] = useState(activeDt.getMonth());

  useEffect(() => {
    if (open) {
      const dt = parseDateStr(activeDate);
      setViewYear(dt.getFullYear());
      setViewMonth(dt.getMonth());
    }
  }, [open, activeDate]);

  if (!open) return null;

  const todayStr = getTodayDateStr();
  const cells = buildMonthGrid(viewYear, viewMonth);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 p-3 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Pilih Tanggal"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-xl dark:border dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Pilih Tanggal
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Tutup kalender"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={goPrevMonth}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            aria-label="Bulan sebelumnya"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {formatMonthYear(viewYear, viewMonth)}
          </span>
          <button
            type="button"
            onClick={goNextMonth}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            aria-label="Bulan berikutnya"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-1 grid grid-cols-7 text-center">
          {HARI_PENDEK.map((hari) => (
            <div key={hari} className="py-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
              {hari}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell) => {
            const isSelected = cell.dateStr === activeDate;
            const isToday = cell.dateStr === todayStr;
            const hasNote = filledDates.has(cell.dateStr);

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => {
                  onSelectDate(cell.dateStr);
                  onClose();
                }}
                className={`relative flex h-11 flex-col items-center justify-center rounded-xl text-sm font-medium transition-colors ${
                  isSelected
                    ? 'bg-teal-700 text-white shadow-sm dark:bg-teal-600'
                    : isToday
                      ? 'border border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-300'
                      : cell.inCurrentMonth
                        ? 'text-slate-800 hover:bg-slate-100 active:bg-slate-200 dark:text-slate-200 dark:hover:bg-slate-800'
                        : 'text-slate-300 hover:bg-slate-50 dark:text-slate-600 dark:hover:bg-slate-800/50'
                }`}
              >
                <span>{cell.day}</span>
                {hasNote && (
                  <span
                    className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                      isSelected ? 'bg-amber-300' : 'bg-teal-600 dark:bg-teal-400'
                    }`}
                    aria-label="Ada catatan"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="h-2 w-2 rounded-full bg-teal-600 dark:bg-teal-400" />
            <span>Tanggal berisi catatan</span>
          </div>
          <button
            type="button"
            onClick={() => {
              onSelectDate(todayStr);
              onClose();
            }}
            className="min-h-9 rounded-lg bg-teal-50 px-3 text-xs font-semibold text-teal-800 hover:bg-teal-100 active:bg-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:hover:bg-teal-900/60"
          >
            Ke Hari Ini
          </button>
        </div>
      </div>
    </div>
  );
}
