import type {
  AppDataState,
  BackupPayload,
  DailyEntryMap,
  EntriesByDate,
  ExportScope,
  TableTemplate,
} from '../types';
import { formatDisplayDateLong, formatDisplayDateShort } from './date';
import { getFilledDates, makeCellKey, validateBackupPayload } from './storage';
import {
  evaluateTableFormulas,
  getCellColorPreset,
  makeCellColorKey,
} from './formula';

const MIME_XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MIME_PDF = 'application/pdf';
const MIME_CSV = 'text/csv;charset=utf-8';
const MIME_JSON = 'application/json;charset=utf-8';

function buildDisplayMatrix(
  template: TableTemplate,
  entry: DailyEntryMap | undefined
): string[][] {
  const evaluated = evaluateTableFormulas(template, entry ?? {});
  const headerRow = ['', ...template.columns.map((c) => c.label || 'Kolom')];
  const bodyRows = template.rows.map((row) => [
    row.label || 'Baris',
    ...template.columns.map((col) => evaluated.get(makeCellKey(row.id, col.id))?.display ?? ''),
  ]);
  return [headerRow, ...bodyRows];
}

function buildExcelMatrix(
  template: TableTemplate,
  entry: DailyEntryMap | undefined
): (string | number)[][] {
  const evaluated = evaluateTableFormulas(template, entry ?? {});
  const headerRow: (string | number)[] = ['', ...template.columns.map((c) => c.label || 'Kolom')];
  const bodyRows = template.rows.map((row) => [
    row.label || 'Baris',
    ...template.columns.map((col) => {
      const cell = evaluated.get(makeCellKey(row.id, col.id));
      if (!cell) return '';
      if (cell.isFormula && !cell.isError && cell.numericValue !== null) {
        return cell.numericValue;
      }
      return cell.display;
    }),
  ]);
  return [headerRow, ...bodyRows];
}

function getTargetDates(
  scope: ExportScope,
  activeDate: string,
  entries: EntriesByDate
): string[] {
  if (scope === 'active') return [activeDate];
  const filled = getFilledDates(entries);
  return filled.length > 0 ? filled : [activeDate];
}

function sanitizeSheetName(name: string, usedNames: Set<string>): string {
  const base = name.replace(/[\\/?*[\]:]/g, '-').slice(0, 31) || 'Catatan';
  let candidate = base;
  let counter = 2;
  while (usedNames.has(candidate)) {
    const suffix = `_${counter}`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    counter++;
  }
  usedNames.add(candidate);
  return candidate;
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function buildExcelBlob(
  template: TableTemplate,
  entries: EntriesByDate,
  activeDate: string,
  scope: ExportScope
): Promise<{ blob: Blob; filename: string }> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const dates = getTargetDates(scope, activeDate, entries);
  const usedNames = new Set<string>();

  for (const date of dates) {
    const matrix = buildExcelMatrix(template, entries[date]);
    const ws = XLSX.utils.aoa_to_sheet(matrix);
    const colCount = template.columns.length + 1;
    ws['!cols'] = Array.from({ length: colCount }, (_, colIdx) => {
      let maxLen = 10;
      for (const row of matrix) {
        const text = String(row[colIdx] ?? '');
        for (const line of text.split(/\r?\n/)) {
          if (line.length > maxLen) maxLen = line.length;
        }
      }
      return { wch: Math.min(48, maxLen + 4) };
    });
    const sheetName = sanitizeSheetName(date, usedNames);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([arrayBuffer], { type: MIME_XLSX });
  const filename =
    scope === 'active'
      ? `catatan-${activeDate}.xlsx`
      : `catatan-semua-tanggal.xlsx`;

  return { blob, filename };
}

export async function exportExcelFile(
  template: TableTemplate,
  entries: EntriesByDate,
  activeDate: string,
  scope: ExportScope
): Promise<string> {
  const { blob, filename } = await buildExcelBlob(template, entries, activeDate, scope);
  triggerDownload(blob, filename);
  return filename;
}

function escapeCsvCell(value: string): string {
  const needsQuotes = /[",\r\n]/.test(value);
  const escaped = value.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
}

export function exportCsvFile(
  template: TableTemplate,
  entries: EntriesByDate,
  activeDate: string
): string {
  const matrix = buildDisplayMatrix(template, entries[activeDate]);
  const csvContent =
    '\uFEFF' +
    matrix.map((row) => row.map((cell) => escapeCsvCell(cell)).join(',')).join('\r\n');
  const blob = new Blob([csvContent], { type: MIME_CSV });
  const filename = `catatan-${activeDate}.csv`;
  triggerDownload(blob, filename);
  return filename;
}

export async function buildPdfBlob(
  template: TableTemplate,
  entries: EntriesByDate,
  activeDate: string,
  scope: ExportScope
): Promise<{ blob: Blob; filename: string }> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableModule.default;

  const orientation = template.columns.length > 4 ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const dates = getTargetDates(scope, activeDate, entries);

  dates.forEach((date, index) => {
    if (index > 0) doc.addPage();

    const dateEntry = entries[date] ?? {};
    const evaluated = evaluateTableFormulas(template, dateEntry);

    doc.setFontSize(14);
    doc.setTextColor(15, 118, 110);
    doc.text('Catatan Tabel Harian', 14, 15);

    doc.setFontSize(11);
    doc.setTextColor(51, 65, 85);
    doc.text(formatDisplayDateLong(date), 14, 22);

    const head = [['', ...template.columns.map((c) => c.label || 'Kolom')]];
    const body = template.rows.map((row) => [
      row.label || 'Baris',
      ...template.columns.map((col) => evaluated.get(makeCellKey(row.id, col.id))?.display ?? ''),
    ]);

    autoTable(doc, {
      startY: 27,
      head,
      body,
      theme: 'grid',
      styles: {
        fontSize: 9,
        cellPadding: 3,
        overflow: 'linebreak',
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [15, 118, 110],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: {
          fillColor: [240, 253, 250],
          fontStyle: 'bold',
          cellWidth: 38,
        },
      },
      didParseCell: (hookData) => {
        if (hookData.section !== 'body' || hookData.column.index === 0) return;
        const row = template.rows[hookData.row.index];
        const col = template.columns[hookData.column.index - 1];
        if (!row || !col) return;
        const colorId = dateEntry[makeCellColorKey(row.id, col.id)];
        const preset = getCellColorPreset(colorId);
        if (preset.pdfRgb) {
          hookData.cell.styles.fillColor = preset.pdfRgb;
        }
      },
    });
  });

  const blob = doc.output('blob');
  const filename =
    scope === 'active'
      ? `catatan-${activeDate}.pdf`
      : `catatan-semua-tanggal.pdf`;

  return { blob: new Blob([blob], { type: MIME_PDF }), filename };
}

export async function exportPdfFile(
  template: TableTemplate,
  entries: EntriesByDate,
  activeDate: string,
  scope: ExportScope
): Promise<string> {
  const { blob, filename } = await buildPdfBlob(template, entries, activeDate, scope);
  triggerDownload(blob, filename);
  return filename;
}

export interface ShareResult {
  mode: 'shared' | 'downloaded' | 'cancelled';
  message: string;
}

export async function shareFileToWhatsApp(
  kind: 'pdf' | 'excel',
  template: TableTemplate,
  entries: EntriesByDate,
  activeDate: string,
  scope: ExportScope
): Promise<ShareResult> {
  const { blob, filename } =
    kind === 'pdf'
      ? await buildPdfBlob(template, entries, activeDate, scope)
      : await buildExcelBlob(template, entries, activeDate, scope);

  const mimeType = kind === 'pdf' ? MIME_PDF : MIME_XLSX;
  const title =
    scope === 'active'
      ? `Catatan Harian ${formatDisplayDateShort(activeDate)}`
      : 'Catatan Harian (Semua Tanggal)';

  const file = new File([blob], filename, { type: mimeType });

  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] }));

  if (canShareFiles) {
    try {
      await navigator.share({
        files: [file],
        title,
      });
      return { mode: 'shared', message: 'Menu bagikan dibuka.' };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { mode: 'cancelled', message: 'Berbagi file dibatalkan.' };
      }
    }
  }

  triggerDownload(blob, filename);
  return {
    mode: 'downloaded',
    message: `Browser tidak mendukung bagikan langsung. File ${filename} diunduh otomatis.`,
  };
}

export function buildWhatsAppText(
  template: TableTemplate,
  entries: EntriesByDate,
  activeDate: string
): string {
  const entry = entries[activeDate] || {};
  const evaluated = evaluateTableFormulas(template, entry);
  const lines: string[] = [];
  lines.push(`*Catatan Harian — ${formatDisplayDateLong(activeDate)}*`);
  lines.push('');

  let filledCount = 0;

  for (const row of template.rows) {
    const colLines: string[] = [];
    for (const col of template.columns) {
      const val = (evaluated.get(makeCellKey(row.id, col.id))?.display ?? '').trim();
      if (val) {
        colLines.push(`  • ${col.label || 'Kolom'}: ${val}`);
        filledCount++;
      }
    }
    if (colLines.length > 0) {
      lines.push(`*${row.label || 'Baris'}*`);
      lines.push(...colLines);
      lines.push('');
    }
  }

  if (filledCount === 0) {
    lines.push('_(Belum ada isi catatan pada tanggal ini)_');
  }

  return lines.join('\n').trim();
}

export function openWhatsAppText(
  template: TableTemplate,
  entries: EntriesByDate,
  activeDate: string
): void {
  const text = buildWhatsAppText(template, entries, activeDate);
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function exportBackupJson(state: AppDataState, activeDate: string): string {
  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    template: state.template,
    templateUpdatedAt: state.templateUpdatedAt,
    entries: state.entries,
    entriesUpdatedAt: state.entriesUpdatedAt,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: MIME_JSON });
  const filename = `backup-catatan-${activeDate}.json`;
  triggerDownload(blob, filename);
  return filename;
}

export async function parseBackupFile(file: File): Promise<BackupPayload> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('File bukan format JSON yang valid.');
  }
  const validated = validateBackupPayload(parsed);
  if (!validated) {
    throw new Error('Struktur file backup tidak sesuai dengan aplikasi ini.');
  }
  return validated;
}
