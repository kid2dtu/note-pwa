import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  GripVertical,
  LockOpen,
  Plus,
  Trash2,
} from 'lucide-react';
import type { DailyEntryMap, TableTemplate } from '../types';
import { makeCellKey } from '../utils/storage';
import {
  colIndexToLetter,
  evaluateTableFormulas,
  formatCellRef,
  getCellColorPreset,
  isFormulaText,
  makeCellColorKey,
} from '../utils/formula';

export interface ActiveCellCoord {
  rowId: string;
  colId: string;
}

interface NoteTableProps {
  template: TableTemplate;
  entry: DailyEntryMap;
  isLocked: boolean;
  searchQuery: string;
  activeCell: ActiveCellCoord | null;
  multiSelectMode: boolean;
  selectedCellKeys: Set<string>;
  cellInputMode: 'decimal' | 'text';
  editorFocusSeq: number;
  onSelectCell: (coord: ActiveCellCoord | null) => void;
  onStartMultiSelect: (coord: ActiveCellCoord) => void;
  onToggleSelectCell: (coord: ActiveCellCoord) => void;
  onSelectRangeTo: (coord: ActiveCellCoord) => void;
  onStepCell: (dRow: number, dCol: number) => void;
  onCellChange: (rowId: string, colId: string, value: string) => void;
  onColumnLabelChange: (colId: string, label: string) => void;
  onRowLabelChange: (rowId: string, label: string) => void;
  onAddColumn: () => void;
  onAddRow: () => void;
  onMoveColumn: (fromIndex: number, toIndex: number) => void;
  onMoveRow: (fromIndex: number, toIndex: number) => void;
  onRequestDeleteColumn: (colId: string, label: string) => void;
  onRequestDeleteRow: (rowId: string, label: string) => void;
}

interface ActiveCellEditorProps {
  value: string;
  inputMode: 'decimal' | 'text';
  focusSeq: number;
  onChange: (value: string) => void;
  onStepCell: (dRow: number, dCol: number) => void;
  onClose: () => void;
  ariaLabel: string;
}

function ActiveCellEditor({
  value,
  inputMode,
  focusSeq,
  onChange,
  onStepCell,
  onClose,
  ariaLabel,
}: ActiveCellEditorProps) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const effectiveInputMode = isFormulaText(value) ? 'text' : inputMode;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(44, el.scrollHeight)}px`;
  }, [value]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const len = el.value.length;
    el.setSelectionRange(len, len);
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, []);

  // Re-focus singkat agar Gboard/keyboard mobile langsung berganti layout saat 123 <-> ABC diketuk
  useEffect(() => {
    if (focusSeq === 0) return;
    const el = ref.current;
    if (!el) return;
    el.blur();
    const timer = window.setTimeout(() => {
      el.focus({ preventScroll: true });
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }, 20);
    return () => window.clearTimeout(timer);
  }, [focusSeq]);

  return (
    <textarea
      ref={ref}
      rows={1}
      inputMode={effectiveInputMode}
      enterKeyHint="next"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Tab') {
          e.preventDefault();
          onStepCell(0, e.shiftKey ? -1 : 1);
        } else if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          onStepCell(1, 0);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
      placeholder="Tulis atau =SUM(...)"
      aria-label={ariaLabel}
      className="block min-h-[44px] w-full resize-none bg-transparent px-3 py-2.5 text-[15px] leading-snug text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
    />
  );
}

/** Hitung panjang baris teks terpanjang (mengabaikan baris baru) */
function getMaxLineLength(text: string): number {
  if (!text) return 0;
  let max = 0;
  for (const line of text.split(/\r?\n/)) {
    if (line.length > max) max = line.length;
  }
  return max;
}

/** Hitung lebar piksel ideal kolom agar pas dengan isi tapi tetap nyaman di HP */
function computeColumnWidthPx(maxChars: number, minPx: number, maxPx: number): number {
  const estimated = Math.round(maxChars * 8.6 + 34);
  return Math.max(minPx, Math.min(maxPx, estimated));
}

/** Cek apakah teks rumus sedang menunggu referensi sel (berakhir operator / kurung buka / koma / titik dua) */
function isWaitingForCellRef(raw: string): boolean {
  if (!isFormulaText(raw)) return false;
  return /[=(+\-*/^,;:<>]\s*$/.test(raw);
}

export function NoteTable({
  template,
  entry,
  isLocked,
  searchQuery,
  activeCell,
  multiSelectMode,
  selectedCellKeys,
  cellInputMode,
  editorFocusSeq,
  onSelectCell,
  onStartMultiSelect,
  onToggleSelectCell,
  onSelectRangeTo,
  onStepCell,
  onCellChange,
  onColumnLabelChange,
  onRowLabelChange,
  onAddColumn,
  onAddRow,
  onMoveColumn,
  onMoveRow,
  onRequestDeleteColumn,
  onRequestDeleteRow,
}: NoteTableProps) {
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isFiltered = normalizedQuery.length > 0;

  // Map indeks asli agar nomor baris spreadsheet tetap konsisten saat dicari
  const indexedRows = useMemo(
    () => template.rows.map((row, index) => ({ row, index })),
    [template.rows]
  );

  const visibleRows = useMemo(
    () =>
      isFiltered
        ? indexedRows.filter(({ row }) => row.label.toLowerCase().includes(normalizedQuery))
        : indexedRows,
    [indexedRows, isFiltered, normalizedQuery]
  );

  // Evaluasi semua rumus pada tanggal aktif
  const evaluatedMap = useMemo(
    () => evaluateTableFormulas(template, entry),
    [template, entry]
  );

  // Hitung lebar otomatis kolom pertama & setiap kolom data mengikuti isi terpanjang
  const { firstColWidth, dataColWidths } = useMemo(() => {
    let maxRowChars = 8; // "Item"
    for (const { row } of visibleRows) {
      maxRowChars = Math.max(maxRowChars, getMaxLineLength(row.label || 'Tanpa Nama'));
    }
    const firstMin = isLocked ? 104 : 152;
    const firstMax = isLocked ? 210 : 230;
    const computedFirst = computeColumnWidthPx(maxRowChars + 3, firstMin, firstMax);

    const colMin = isLocked ? 92 : 156;
    const colMax = 340;
    const computedCols = template.columns.map((col) => {
      let maxChars = getMaxLineLength(col.label || 'Kolom') + 3;
      for (const { row } of visibleRows) {
        const key = makeCellKey(row.id, col.id);
        const evalCell = evaluatedMap.get(key);
        const isEditingThis =
          activeCell?.rowId === row.id && activeCell?.colId === col.id;
        const textToMeasure = isEditingThis
          ? evalCell?.raw ?? ''
          : evalCell?.display ?? '';
        maxChars = Math.max(maxChars, getMaxLineLength(textToMeasure));
      }
      return computeColumnWidthPx(maxChars, colMin, colMax);
    });

    return { firstColWidth: computedFirst, dataColWidths: computedCols };
  }, [activeCell, evaluatedMap, isLocked, template.columns, visibleRows]);

  // State drag-and-drop sentuh & mouse (Pointer Events) untuk baris & kolom
  const [dragState, setDragState] = useState<{
    axis: 'row' | 'col';
    fromIndex: number;
    overIndex: number;
  } | null>(null);

  const dragRef = useRef(dragState);
  dragRef.current = dragState;

  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el) return;

      const attr = current.axis === 'row' ? 'data-row-idx' : 'data-col-idx';
      const target = el.closest(`[${attr}]`);
      if (!target) return;
      const idx = Number(target.getAttribute(attr));
      if (Number.isInteger(idx) && idx >= 0 && idx !== current.overIndex) {
        setDragState((prev) => (prev ? { ...prev, overIndex: idx } : null));
      }
    };

    const handlePointerUp = () => {
      const current = dragRef.current;
      if (current && current.fromIndex !== current.overIndex) {
        if (current.axis === 'row') {
          onMoveRow(current.fromIndex, current.overIndex);
        } else {
          onMoveColumn(current.fromIndex, current.overIndex);
        }
      }
      setDragState(null);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [dragState !== null, onMoveColumn, onMoveRow]);

  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  };

  useEffect(() => {
    return () => cancelLongPress();
  }, []);

  const handleCellPointerDown = (
    e: React.PointerEvent<HTMLTableCellElement>,
    rowId: string,
    colId: string
  ) => {
    if (multiSelectMode) return;
    // Jangan ganggu pemilihan teks / copy-paste bawaan HP saat sel sedang aktif diedit
    if (activeCell?.rowId === rowId && activeCell?.colId === colId) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') return;
    if (e.pointerType !== 'touch' && e.button !== 0) return;
    cancelLongPress();
    longPressOriginRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      suppressNextClickRef.current = true;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(15);
      }
      onStartMultiSelect({ rowId, colId });
      longPressTimerRef.current = null;
    }, 420);
  };

  const handleCellPointerMove = (e: React.PointerEvent<HTMLTableCellElement>) => {
    const origin = longPressOriginRef.current;
    if (!origin) return;
    if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 10) {
      cancelLongPress();
    }
  };

  const handleCellTap = (
    e: React.MouseEvent<HTMLTableCellElement>,
    rowId: string,
    colId: string,
    rowIdx: number,
    colIdx: number
  ) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }

    if (e.shiftKey && (activeCell || multiSelectMode)) {
      e.preventDefault();
      onSelectRangeTo({ rowId, colId });
      return;
    }

    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      if (!multiSelectMode) {
        onStartMultiSelect({ rowId, colId });
      } else {
        onToggleSelectCell({ rowId, colId });
      }
      return;
    }

    if (multiSelectMode) {
      onToggleSelectCell({ rowId, colId });
      return;
    }

    if (activeCell && (activeCell.rowId !== rowId || activeCell.colId !== colId)) {
      const activeKey = makeCellKey(activeCell.rowId, activeCell.colId);
      const activeRaw = entry[activeKey] ?? '';
      if (isWaitingForCellRef(activeRaw)) {
        const refToken = formatCellRef(colIdx, rowIdx);
        onCellChange(activeCell.rowId, activeCell.colId, `${activeRaw}${refToken}`);
        return;
      }
    }
    onSelectCell({ rowId, colId });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Banner indikator saat Gembok Terbuka */}
      {!isLocked && (
        <div className="shrink-0 border-b border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-900/70 dark:bg-amber-950/50">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-amber-900 dark:text-amber-200">
              <LockOpen className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
              <span>Edit kerangka: ketuk panah/seret ⠿ untuk geser baris & kolom.</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onAddRow}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-amber-600 px-2.5 text-xs font-semibold text-white active:bg-amber-700 touch-manipulation"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Baris</span>
              </button>
              <button
                type="button"
                onClick={onAddColumn}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400 bg-white px-2.5 text-xs font-semibold text-amber-900 active:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 touch-manipulation"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Kolom</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Kontainer Tabel Scroll 2 Arah (Dual-Sticky) */}
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain bg-slate-50 dark:bg-slate-950 [-webkit-overflow-scrolling:touch]">
        {template.columns.length === 0 && template.rows.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              Kerangka tabel masih kosong.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {isLocked
                ? 'Ketuk tombol Gembok di atas untuk menambahkan baris dan kolom.'
                : 'Gunakan tombol + Baris dan + Kolom untuk mulai menyusun tabel.'}
            </p>
          </div>
        ) : (
          <table className="w-max min-w-full border-separate border-spacing-0 bg-white dark:bg-slate-900">
            <colgroup>
              <col style={{ width: `${firstColWidth}px`, minWidth: `${firstColWidth}px` }} />
              {template.columns.map((col, idx) => (
                <col
                  key={col.id}
                  style={{
                    width: `${dataColWidths[idx]}px`,
                    minWidth: `${dataColWidths[idx]}px`,
                  }}
                />
              ))}
              {!isLocked && <col style={{ width: '104px', minWidth: '104px' }} />}
            </colgroup>
            <thead>
              <tr>
                {/* Sel Pojok Kiri Atas: terkunci atas & kiri dengan z-index tertinggi */}
                <th
                  scope="col"
                  style={{ width: `${firstColWidth}px`, minWidth: `${firstColWidth}px`, maxWidth: `${firstColWidth}px` }}
                  className="sticky left-0 top-0 z-30 border-b-2 border-r-2 border-slate-300 bg-teal-800 px-3 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-white shadow-[2px_2px_6px_-2px_rgba(15,23,42,0.18)] dark:border-slate-700 dark:bg-teal-950"
                >
                  Item / Baris
                </th>

                {/* Baris Header: menempel di atas */}
                {template.columns.map((col, colIdx) => {
                  const colLetter = colIndexToLetter(colIdx);
                  const colW = dataColWidths[colIdx];
                  const isDraggingThis =
                    dragState?.axis === 'col' && dragState.fromIndex === colIdx;
                  const isDropTarget =
                    dragState?.axis === 'col' &&
                    dragState.overIndex === colIdx &&
                    dragState.fromIndex !== colIdx;

                  return (
                    <th
                      key={col.id}
                      scope="col"
                      data-col-idx={colIdx}
                      style={{ width: `${colW}px`, minWidth: `${colW}px`, maxWidth: '340px' }}
                      className={`sticky top-0 z-20 border-b-2 border-r border-slate-300 p-0 text-left align-middle text-xs font-bold text-white shadow-[0_2px_4px_-2px_rgba(15,23,42,0.15)] transition-colors dark:border-slate-700 ${
                        isDropTarget
                          ? 'bg-amber-600'
                          : isDraggingThis
                            ? 'bg-teal-900 opacity-85'
                            : 'bg-teal-700 dark:bg-teal-900'
                      }`}
                    >
                      {isLocked ? (
                        <div className="flex items-center gap-1.5 px-3 py-2.5">
                          <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded bg-teal-900/50 px-1 text-[10px] font-bold text-teal-100">
                            {colLetter}
                          </span>
                          <span className="truncate text-sm font-semibold leading-tight text-white">
                            {col.label || <span className="italic opacity-70">Tanpa Nama</span>}
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1 px-1.5 py-1.5">
                          {/* Baris kontrol geser kolom + hapus */}
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onPointerDown={(e) => {
                                  e.preventDefault();
                                  setDragState({
                                    axis: 'col',
                                    fromIndex: colIdx,
                                    overIndex: colIdx,
                                  });
                                }}
                                className="flex h-7 w-7 cursor-grab touch-none items-center justify-center rounded-md bg-teal-800/80 text-teal-100 active:cursor-grabbing active:bg-amber-500"
                                aria-label={`Seret kolom ${col.label}`}
                                title="Tahan & geser untuk pindah posisi kolom"
                              >
                                <GripVertical className="h-3.5 w-3.5" />
                              </button>
                              <span className="rounded bg-teal-900/60 px-1.5 py-0.5 text-[10px] font-bold text-teal-100">
                                {colLetter}
                              </span>
                            </div>

                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={colIdx === 0}
                                onClick={() => onMoveColumn(colIdx, colIdx - 1)}
                                className="flex h-7 w-7 items-center justify-center rounded-md bg-teal-800/70 text-white hover:bg-teal-900 disabled:opacity-30 touch-manipulation"
                                aria-label={`Geser kolom ${col.label} ke kiri`}
                                title="Geser kiri"
                              >
                                <ArrowLeft className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={colIdx === template.columns.length - 1}
                                onClick={() => onMoveColumn(colIdx, colIdx + 1)}
                                className="flex h-7 w-7 items-center justify-center rounded-md bg-teal-800/70 text-white hover:bg-teal-900 disabled:opacity-30 touch-manipulation"
                                aria-label={`Geser kolom ${col.label} ke kanan`}
                                title="Geser kanan"
                              >
                                <ArrowRight className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onRequestDeleteColumn(col.id, col.label || 'Kolom ini')
                                }
                                className="flex h-7 w-7 items-center justify-center rounded-md text-teal-100 hover:bg-red-600 hover:text-white active:bg-red-700 touch-manipulation"
                                aria-label={`Hapus kolom ${col.label}`}
                                title="Hapus kolom"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <input
                            type="text"
                            value={col.label}
                            onChange={(e) => onColumnLabelChange(col.id, e.target.value)}
                            placeholder="Nama kolom..."
                            aria-label={`Edit nama kolom ${col.label}`}
                            className="h-8 w-full min-w-0 rounded-lg border border-teal-500/60 bg-teal-800/70 px-2 text-sm font-semibold text-white placeholder:text-teal-200/70 focus:border-amber-300 focus:bg-teal-900 focus:outline-none"
                          />
                        </div>
                      )}
                    </th>
                  );
                })}

                {/* Tombol + Kolom di ujung kanan header saat gembok terbuka */}
                {!isLocked && (
                  <th
                    scope="col"
                    className="sticky top-0 z-20 min-w-[104px] border-b-2 border-slate-300 bg-teal-700/95 px-2 py-2 text-center dark:border-slate-700 dark:bg-teal-900/95"
                  >
                    <button
                      type="button"
                      onClick={onAddColumn}
                      className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-white/15 px-2.5 text-xs font-semibold text-white hover:bg-white/25 active:bg-white/30 touch-manipulation"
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
                    className="border-b border-slate-200 px-4 py-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400"
                  >
                    {isFiltered
                      ? `Tidak ada baris yang cocok dengan "${searchQuery}".`
                      : 'Belum ada baris. Buka gembok lalu ketuk + Baris.'}
                  </td>
                </tr>
              ) : (
                visibleRows.map(({ row, index: rowIdx }, renderPos) => {
                  const rowStripe =
                    renderPos % 2 === 0
                      ? 'bg-white dark:bg-slate-900'
                      : 'bg-slate-50/50 dark:bg-slate-900/60';
                  const stickyStripe =
                    renderPos % 2 === 0
                      ? 'bg-teal-50/80 dark:bg-slate-800'
                      : 'bg-teal-50 dark:bg-slate-800/80';

                  const isDraggingRow =
                    dragState?.axis === 'row' && dragState.fromIndex === rowIdx;
                  const isDropRow =
                    dragState?.axis === 'row' &&
                    dragState.overIndex === rowIdx &&
                    dragState.fromIndex !== rowIdx;

                  return (
                    <tr
                      key={row.id}
                      data-row-idx={rowIdx}
                      className={`${rowStripe} ${isDraggingRow ? 'opacity-65' : ''}`}
                    >
                      {/* Kolom Pertama: menempel di kiri */}
                      <th
                        scope="row"
                        style={{
                          width: `${firstColWidth}px`,
                          minWidth: `${firstColWidth}px`,
                          maxWidth: `${firstColWidth}px`,
                        }}
                        className={`sticky left-0 z-10 border-b border-r-2 border-slate-300 p-0 text-left align-top shadow-[2px_0_5px_-2px_rgba(15,23,42,0.1)] transition-colors dark:border-slate-700 ${
                          isDropRow ? 'bg-amber-200 dark:bg-amber-800/70' : stickyStripe
                        }`}
                      >
                        {isLocked ? (
                          <div className="flex items-start gap-1.5 px-2.5 py-3">
                            <span className="mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded bg-teal-200/70 px-1 text-[10px] font-bold text-teal-900 dark:bg-teal-900/70 dark:text-teal-300">
                              {rowIdx + 1}
                            </span>
                            <span className="break-words text-sm font-semibold leading-snug text-slate-800 dark:text-slate-100">
                              {row.label || (
                                <span className="italic text-slate-400 dark:text-slate-500">Tanpa Nama</span>
                              )}
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-1 p-1.5">
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1">
                                {!isFiltered && (
                                  <button
                                    type="button"
                                    onPointerDown={(e) => {
                                      e.preventDefault();
                                      setDragState({
                                        axis: 'row',
                                        fromIndex: rowIdx,
                                        overIndex: rowIdx,
                                      });
                                    }}
                                    className="flex h-7 w-6 cursor-grab touch-none items-center justify-center rounded-md bg-teal-200/80 text-teal-900 active:cursor-grabbing active:bg-amber-400 dark:bg-slate-700 dark:text-teal-300"
                                    aria-label={`Seret baris ${row.label}`}
                                    title="Tahan & geser untuk pindah posisi baris"
                                  >
                                    <GripVertical className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <span className="rounded bg-teal-200/70 px-1.5 py-0.5 text-[10px] font-bold text-teal-900 dark:bg-teal-900/70 dark:text-teal-300">
                                  {rowIdx + 1}
                                </span>
                              </div>

                              <div className="flex items-center gap-0.5">
                                {!isFiltered && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={rowIdx === 0}
                                      onClick={() => onMoveRow(rowIdx, rowIdx - 1)}
                                      className="flex h-7 w-7 items-center justify-center rounded-md bg-white/90 text-slate-700 hover:bg-teal-100 disabled:opacity-30 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600 touch-manipulation"
                                      aria-label={`Geser baris ${row.label} ke atas`}
                                      title="Geser atas"
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={rowIdx === template.rows.length - 1}
                                      onClick={() => onMoveRow(rowIdx, rowIdx + 1)}
                                      className="flex h-7 w-7 items-center justify-center rounded-md bg-white/90 text-slate-700 hover:bg-teal-100 disabled:opacity-30 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600 touch-manipulation"
                                      aria-label={`Geser baris ${row.label} ke bawah`}
                                      title="Geser bawah"
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    onRequestDeleteRow(row.id, row.label || 'Baris ini')
                                  }
                                  className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-red-100 hover:text-red-600 active:bg-red-200 dark:text-slate-400 dark:hover:bg-red-950 dark:hover:text-red-400 touch-manipulation"
                                  aria-label={`Hapus baris ${row.label}`}
                                  title="Hapus baris"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <input
                              type="text"
                              value={row.label}
                              onChange={(e) => onRowLabelChange(row.id, e.target.value)}
                              placeholder="Nama baris..."
                              aria-label={`Edit nama baris ${row.label}`}
                              className="h-8 w-full min-w-0 rounded-lg border border-teal-300 bg-white px-2 text-sm font-semibold text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                            />
                          </div>
                        )}
                      </th>

                      {/* Sel Isi Catatan */}
                      {template.columns.map((col, colIdx) => {
                        const cellKey = makeCellKey(row.id, col.id);
                        const colorKey = makeCellColorKey(row.id, col.id);
                        const colorPreset = getCellColorPreset(entry[colorKey]);
                        const evalCell = evaluatedMap.get(cellKey);
                        const rawVal = evalCell?.raw ?? '';
                        const displayVal = evalCell?.display ?? '';
                        const isFormula = Boolean(evalCell?.isFormula);
                        const isError = Boolean(evalCell?.isError);
                        const isSelected =
                          !multiSelectMode &&
                          activeCell?.rowId === row.id &&
                          activeCell?.colId === col.id;
                        const isMultiSelected =
                          multiSelectMode && selectedCellKeys.has(cellKey);

                        const colW = dataColWidths[colIdx];
                        return (
                          <td
                            key={col.id}
                            data-col-idx={colIdx}
                            style={{ width: `${colW}px`, minWidth: `${colW}px`, maxWidth: '340px' }}
                            onPointerDown={(e) => handleCellPointerDown(e, row.id, col.id)}
                            onPointerMove={handleCellPointerMove}
                            onPointerUp={cancelLongPress}
                            onPointerCancel={cancelLongPress}
                            onClick={(e) => handleCellTap(e, row.id, col.id, rowIdx, colIdx)}
                            className={`relative border-b border-r border-slate-200 p-0 align-top transition-colors dark:border-slate-800 ${
                              multiSelectMode ? 'cursor-pointer select-none' : 'cursor-text'
                            } ${
                              isMultiSelected
                                ? 'bg-sky-100/90 ring-2 ring-inset ring-sky-600 dark:bg-sky-900/50 dark:ring-sky-400'
                                : `${colorPreset.bgClass} ${
                                    isSelected ? 'ring-2 ring-inset ring-teal-600 dark:ring-teal-400' : ''
                                  }`
                            }`}
                          >
                            {isMultiSelected && (
                              <span
                                className="pointer-events-none absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-sky-600 text-white shadow-2xs dark:bg-sky-500"
                                aria-label="Sel dipilih"
                              >
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </span>
                            )}

                            {isFormula && !isSelected && !isMultiSelected && (
                              <span
                                className="pointer-events-none absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-teal-600/70 dark:bg-teal-400/80"
                                title={`Rumus: ${rawVal}`}
                              />
                            )}

                            {isSelected ? (
                              <ActiveCellEditor
                                value={rawVal}
                                inputMode={cellInputMode}
                                focusSeq={editorFocusSeq}
                                onChange={(val) => onCellChange(row.id, col.id, val)}
                                onStepCell={onStepCell}
                                onClose={() => onSelectCell(null)}
                                ariaLabel={`${row.label || 'Baris'} - ${col.label || 'Kolom'} (${formatCellRef(colIdx, rowIdx)})`}
                              />
                            ) : (
                              <div
                                className={`min-h-[44px] w-full whitespace-pre-wrap break-words px-3 py-2.5 text-[15px] leading-snug ${
                                  isError
                                    ? 'font-semibold text-red-600 dark:text-red-400'
                                    : isFormula
                                      ? 'font-semibold text-teal-900 dark:text-teal-300'
                                      : displayVal
                                        ? 'text-slate-900 dark:text-slate-100'
                                        : 'text-slate-300 dark:text-slate-600'
                                }`}
                              >
                                {displayVal || 'Tulis...'}
                              </div>
                            )}
                          </td>
                        );
                      })}

                      {!isLocked && (
                        <td className="border-b border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-900/40" />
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
                    className="border-b border-slate-200 bg-amber-50/50 p-2.5 dark:border-slate-800 dark:bg-amber-950/30"
                  >
                    <button
                      type="button"
                      onClick={onAddRow}
                      className="sticky left-2.5 inline-flex h-10 items-center gap-1.5 rounded-xl border border-dashed border-amber-500 bg-white px-4 text-sm font-semibold text-amber-800 active:bg-amber-100 dark:border-amber-600 dark:bg-slate-900 dark:text-amber-300 touch-manipulation"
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
