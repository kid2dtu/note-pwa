import { useEffect, useRef } from 'react';
import { LockOpen, Plus, Trash2 } from 'lucide-react';
import type { DailyEntryMap, TableTemplate } from '../types';
import { makeCellKey } from '../utils/storage';

interface NoteTableProps {
  template: TableTemplate;
  entry: DailyEntryMap;
  isLocked: boolean;
  searchQuery: string;
  onCellChange: (rowId: string, colId: string, value: string) => void;
  onColumnLabelChange: (colId: string, label: string) => void;
  onRowLabelChange: (rowId: string, label: string) => void;
  onAddColumn: () => void;
  onAddRow: () => void;
  onRequestDeleteColumn: (colId: string, label: string) => void;
  onRequestDeleteRow: (rowId: string, label: string) => void;
}

interface AutoTextareaProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel: string;
}

function AutoTextarea({ value, onChange, placeholder, ariaLabel }: AutoTextareaProps) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(44, el.scrollHeight)}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className="block min-h-[44px] w-full resize-none bg-transparent px-3 py-2.5 text-[15px] leading-snug text-slate-900 placeholder:text-slate-300 focus:bg-teal-50/40 focus:outline-none"
    />
  );
}

export function NoteTable({
  template,
  entry,
  isLocked,
  searchQuery,
  onCellChange,
  onColumnLabelChange,
  onRowLabelChange,
  onAddColumn,
  onAddRow,
  onRequestDeleteColumn,
  onRequestDeleteRow,
}: NoteTableProps) {
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleRows = normalizedQuery
    ? template.rows.filter((row) => row.label.toLowerCase().includes(normalizedQuery))
    : template.rows;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Banner indikator saat Gembok Terbuka */}
      {!isLocked && (
        <div className="shrink-0 border-b border-amber-200 bg-amber-50 px-3 py-2">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-amber-900">
              <LockOpen className="h-3.5 w-3.5 shrink-0 text-amber-700" />
              <span>Kerangka terbuka: ubah nama, tambah, atau hapus baris & kolom.</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onAddRow}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-amber-600 px-2.5 text-xs font-semibold text-white active:bg-amber-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Baris</span>
              </button>
              <button
                type="button"
                onClick={onAddColumn}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400 bg-white px-2.5 text-xs font-semibold text-amber-900 active:bg-amber-100"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Kolom</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Kontainer Tabel Scroll 2 Arah (Dual-Sticky) */}
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain bg-slate-50">
        {template.columns.length === 0 && template.rows.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-600">
              Kerangka tabel masih kosong.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {isLocked
                ? 'Ketuk tombol Gembok di atas untuk menambahkan baris dan kolom.'
                : 'Gunakan tombol + Baris dan + Kolom untuk mulai menyusun tabel.'}
            </p>
          </div>
        ) : (
          <table className="w-max min-w-full border-separate border-spacing-0 bg-white">
            <thead>
              <tr>
                {/* Sel Pojok Kiri Atas: terkunci atas & kiri dengan z-index tertinggi */}
                <th
                  scope="col"
                  className="sticky left-0 top-0 z-30 w-[132px] min-w-[132px] max-w-[160px] border-b-2 border-r-2 border-slate-300 bg-teal-800 px-3 py-3 text-left text-xs font-bold uppercase tracking-wide text-white shadow-[2px_2px_6px_-2px_rgba(15,23,42,0.18)] sm:w-[170px] sm:min-w-[170px]"
                >
                  Item / Baris
                </th>

                {/* Baris Header: menempel di atas */}
                {template.columns.map((col) => (
                  <th
                    key={col.id}
                    scope="col"
                    className="sticky top-0 z-20 min-w-[165px] max-w-[260px] border-b-2 border-r border-slate-300 bg-teal-700 p-0 text-left align-middle text-xs font-bold text-white shadow-[0_2px_4px_-2px_rgba(15,23,42,0.15)] sm:min-w-[200px]"
                  >
                    {isLocked ? (
                      <div className="px-3 py-3 text-sm font-semibold leading-tight text-white">
                        {col.label || <span className="italic opacity-70">Tanpa Nama</span>}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 px-1.5 py-1.5">
                        <input
                          type="text"
                          value={col.label}
                          onChange={(e) => onColumnLabelChange(col.id, e.target.value)}
                          placeholder="Nama kolom..."
                          aria-label={`Edit nama kolom ${col.label}`}
                          className="h-9 w-full min-w-0 rounded-lg border border-teal-500/60 bg-teal-800/70 px-2 text-sm font-semibold text-white placeholder:text-teal-200/70 focus:border-amber-300 focus:bg-teal-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => onRequestDeleteColumn(col.id, col.label || 'Kolom ini')}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-teal-100 hover:bg-red-600 hover:text-white active:bg-red-700"
                          aria-label={`Hapus kolom ${col.label}`}
                          title="Hapus kolom"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </th>
                ))}

                {/* Tombol + Kolom di ujung kanan header saat gembok terbuka */}
                {!isLocked && (
                  <th
                    scope="col"
                    className="sticky top-0 z-20 min-w-[108px] border-b-2 border-slate-300 bg-teal-700/95 px-2 py-2 text-center"
                  >
                    <button
                      type="button"
                      onClick={onAddColumn}
                      className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-white/15 px-2.5 text-xs font-semibold text-white hover:bg-white/25 active:bg-white/30"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Kolom</span>
                    </button>
                  </th>
                )}
              </tr>
            </thead>

            <tbody>
              {visibleRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={template.columns.length + (!isLocked ? 2 : 1)}
                    className="border-b border-slate-200 px-4 py-10 text-center text-sm text-slate-500"
                  >
                    {normalizedQuery
                      ? `Tidak ada baris yang cocok dengan "${searchQuery}".`
                      : 'Belum ada baris. Buka gembok lalu ketuk + Baris.'}
                  </td>
                </tr>
              ) : (
                visibleRows.map((row, rowIdx) => {
                  const rowStripe = rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60';
                  const stickyStripe = rowIdx % 2 === 0 ? 'bg-teal-50/75' : 'bg-teal-50';

                  return (
                    <tr key={row.id} className={rowStripe}>
                      {/* Kolom Pertama: menempel di kiri */}
                      <th
                        scope="row"
                        className={`sticky left-0 z-10 w-[132px] min-w-[132px] max-w-[160px] border-b border-r-2 border-slate-300 p-0 text-left align-top shadow-[2px_0_5px_-2px_rgba(15,23,42,0.1)] sm:w-[170px] sm:min-w-[170px] ${stickyStripe}`}
                      >
                        {isLocked ? (
                          <div className="px-3 py-3 text-sm font-semibold leading-snug text-slate-800 break-words">
                            {row.label || <span className="italic text-slate-400">Tanpa Nama</span>}
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 p-1.5">
                            <input
                              type="text"
                              value={row.label}
                              onChange={(e) => onRowLabelChange(row.id, e.target.value)}
                              placeholder="Nama baris..."
                              aria-label={`Edit nama baris ${row.label}`}
                              className="h-9 w-full min-w-0 rounded-lg border border-teal-300 bg-white px-2 text-sm font-semibold text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => onRequestDeleteRow(row.id, row.label || 'Baris ini')}
                              className="flex h-9 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-red-100 hover:text-red-600 active:bg-red-200"
                              aria-label={`Hapus baris ${row.label}`}
                              title="Hapus baris"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </th>

                      {/* Sel Isi Catatan */}
                      {template.columns.map((col) => {
                        const cellKey = makeCellKey(row.id, col.id);
                        const cellValue = entry[cellKey] ?? '';
                        return (
                          <td
                            key={col.id}
                            className="min-w-[165px] max-w-[260px] border-b border-r border-slate-200 p-0 align-top sm:min-w-[200px]"
                          >
                            <AutoTextarea
                              value={cellValue}
                              onChange={(val) => onCellChange(row.id, col.id, val)}
                              placeholder="Tulis..."
                              ariaLabel={`${row.label || 'Baris'} - ${col.label || 'Kolom'}`}
                            />
                          </td>
                        );
                      })}

                      {!isLocked && (
                        <td className="border-b border-slate-200 bg-slate-50/50" />
                      )}
                    </tr>
                  );
                })
              )}

              {/* Tombol + Baris di bagian bawah tabel saat gembok terbuka */}
              {!isLocked && (
                <tr>
                  <td
                    colSpan={template.columns.length + 2}
                    className="border-b border-slate-200 bg-amber-50/50 p-2.5"
                  >
                    <button
                      type="button"
                      onClick={onAddRow}
                      className="sticky left-2.5 inline-flex h-10 items-center gap-1.5 rounded-xl border border-dashed border-amber-500 bg-white px-4 text-sm font-semibold text-amber-800 active:bg-amber-100"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Tambah Baris</span>
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
