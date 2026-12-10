import { useRef, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  FileDown,
  MessageCircle,
  Share2,
  Upload,
  Download,
  X,
} from 'lucide-react';
import type { AppDataState, ExportScope } from '../types';
import { formatDisplayDateShort } from '../utils/date';
import { getFilledDates } from '../utils/storage';
import {
  exportBackupJson,
  exportCsvFile,
  exportExcelFile,
  exportPdfFile,
  openWhatsAppText,
  shareFileToWhatsApp,
} from '../utils/exportUtils';

interface ExportModalProps {
  open: boolean;
  activeDate: string;
  dataState: AppDataState;
  onNotify: (text: string, tone?: 'info' | 'success' | 'error') => void;
  onSelectRestoreFile: (file: File) => void;
  onClose: () => void;
}

export function ExportModal({
  open,
  activeDate,
  dataState,
  onNotify,
  onSelectRestoreFile,
  onClose,
}: ExportModalProps) {
  const [scope, setScope] = useState<ExportScope>('active');
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const filledCount = getFilledDates(dataState.entries).length;

  const handleExcel = async () => {
    setBusy(true);
    try {
      const filename = await exportExcelFile(
        dataState.template,
        dataState.entries,
        activeDate,
        scope
      );
      onNotify(`File ${filename} berhasil diunduh.`, 'success');
    } catch {
      onNotify('Gagal membuat file Excel.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCsv = () => {
    try {
      const filename = exportCsvFile(dataState.template, dataState.entries, activeDate);
      onNotify(`File ${filename} berhasil diunduh.`, 'success');
    } catch {
      onNotify('Gagal membuat file CSV.', 'error');
    }
  };

  const handlePdf = async () => {
    setBusy(true);
    try {
      const filename = await exportPdfFile(
        dataState.template,
        dataState.entries,
        activeDate,
        scope
      );
      onNotify(`File ${filename} berhasil diunduh.`, 'success');
    } catch {
      onNotify('Gagal membuat file PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleShareWaFile = async (kind: 'pdf' | 'excel') => {
    setBusy(true);
    try {
      const result = await shareFileToWhatsApp(
        kind,
        dataState.template,
        dataState.entries,
        activeDate,
        scope
      );
      if (result.mode === 'shared') {
        onNotify(result.message, 'success');
      } else if (result.mode === 'downloaded') {
        onNotify(result.message, 'info');
      }
    } catch {
      onNotify('Gagal membagikan file.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleWaText = () => {
    openWhatsAppText(dataState.template, dataState.entries, activeDate);
    onNotify('Membuka WhatsApp dengan teks catatan...', 'info');
  };

  const handleBackup = () => {
    try {
      const filename = exportBackupJson(dataState, activeDate);
      onNotify(`Backup ${filename} berhasil diunduh.`, 'success');
    } catch {
      onNotify('Gagal membuat file backup JSON.', 'error');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      onSelectRestoreFile(file);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 p-3 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={onClose}
    >
      <div
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl dark:border dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2
              id="export-modal-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              Ekspor, WhatsApp &amp; Backup
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              100% diproses di perangkat Anda (tetap jalan offline)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Tutup menu ekspor"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Pilihan Cakupan */}
        <div className="mt-4">
          <span className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Cakupan Data (Excel &amp; PDF)
          </span>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setScope('active')}
              className={`min-h-10 rounded-lg px-2 text-xs font-semibold transition-colors ${
                scope === 'active'
                  ? 'bg-white text-teal-800 shadow-xs dark:bg-slate-700 dark:text-teal-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Tanggal Aktif ({formatDisplayDateShort(activeDate)})
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`min-h-10 rounded-lg px-2 text-xs font-semibold transition-colors ${
                scope === 'all'
                  ? 'bg-white text-teal-800 shadow-xs dark:bg-slate-700 dark:text-teal-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Semua Tanggal Terisi ({filledCount})
            </button>
          </div>
        </div>

        {/* Bagian Unduh File */}
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Unduh Dokumen
          </h3>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleExcel}
              className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-semibold text-slate-800 hover:border-teal-300 hover:bg-teal-50/40 active:bg-teal-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-teal-600"
            >
              <FileSpreadsheet className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <span>Excel (.xlsx)</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handlePdf}
              className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-semibold text-slate-800 hover:border-teal-300 hover:bg-teal-50/40 active:bg-teal-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-teal-600"
            >
              <FileText className="h-5 w-5 text-red-600 dark:text-red-400" />
              <span>PDF (.pdf)</span>
            </button>

            <button
              type="button"
              onClick={handleCsv}
              className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-semibold text-slate-800 hover:border-teal-300 hover:bg-teal-50/40 active:bg-teal-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-teal-600"
              title="Ekspor tabel tanggal aktif ke CSV"
            >
              <FileDown className="h-5 w-5 text-sky-600 dark:text-sky-400" />
              <span>CSV (Aktif)</span>
            </button>
          </div>
        </div>

        {/* Bagian WhatsApp */}
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Kirim &amp; Bagikan ke WhatsApp
          </h3>
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleShareWaFile('pdf')}
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-60"
              >
                <Share2 className="h-4 w-4 shrink-0" />
                <span>Bagikan PDF</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleShareWaFile('excel')}
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800 active:bg-teal-900 disabled:opacity-60 dark:bg-teal-600"
              >
                <Share2 className="h-4 w-4 shrink-0" />
                <span>Bagikan Excel</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleWaText}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 active:bg-emerald-200 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <MessageCircle className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Kirim Teks ke WA ({formatDisplayDateShort(activeDate)})</span>
            </button>
          </div>
        </div>

        {/* Bagian Backup & Restore */}
        <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Backup &amp; Restore Data (.json)
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleBackup}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 active:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <span>Unduh Backup</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 active:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Upload className="h-4 w-4 text-amber-700 dark:text-amber-400" />
              <span>Restore JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
