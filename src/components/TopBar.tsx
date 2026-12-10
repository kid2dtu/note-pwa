import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  Download,
  Lock,
  LockOpen,
  Monitor,
  Moon,
  RotateCcw,
  Search,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import type { SyncStatus } from '../types';
import { formatDisplayDateShort, getTodayDateStr } from '../utils/date';
import { getThemeLabel, type ThemeMode } from '../utils/theme';

interface TopBarProps {
  activeDate: string;
  isLocked: boolean;
  cloudConnected: boolean;
  username?: string;
  syncStatus: SyncStatus;
  searchQuery: string;
  canInstallPwa: boolean;
  canUndo: boolean;
  compactMobile: boolean;
  themeMode: ThemeMode;
  onPrevDate: () => void;
  onNextDate: () => void;
  onTodayDate: () => void;
  onOpenCalendar: () => void;
  onToggleLock: () => void;
  onOpenCloudModal: () => void;
  onOpenExportModal: () => void;
  onInstallPwa: () => void;
  onUndo: () => void;
  onCycleTheme: () => void;
  onSearchChange: (value: string) => void;
  onCopyYesterday: () => void;
}

export function TopBar({
  activeDate,
  isLocked,
  cloudConnected,
  username,
  syncStatus,
  searchQuery,
  canInstallPwa,
  canUndo,
  compactMobile,
  themeMode,
  onPrevDate,
  onNextDate,
  onTodayDate,
  onOpenCalendar,
  onToggleLock,
  onOpenCloudModal,
  onOpenExportModal,
  onInstallPwa,
  onUndo,
  onCycleTheme,
  onSearchChange,
  onCopyYesterday,
}: TopBarProps) {
  const isToday = activeDate === getTodayDateStr();

  const statusConfig =
    syncStatus === 'synced'
      ? {
          label: 'Tersinkron',
          dot: 'bg-emerald-500',
          badge:
            'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
        }
      : syncStatus === 'saving'
        ? {
            label: 'Menyimpan...',
            dot: 'bg-amber-500 animate-pulse',
            badge:
              'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
          }
        : {
            label: 'Offline / Menunggu Sinyal',
            dot: 'bg-slate-400',
            badge:
              'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
          };

  const ThemeIcon = themeMode === 'light' ? Sun : themeMode === 'dark' ? Moon : Monitor;
  const themeLabel = getThemeLabel(themeMode);

  return (
    <header className="sticky top-0 z-40 shrink-0 border-b border-slate-200 bg-white/95 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-3 py-2.5">
        {/* Baris 1: Judul, Status Cloud (jika aktif), dan Tombol Aksi */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-base font-bold tracking-tight text-teal-800 dark:text-teal-400">
              Catatan Tabel
            </h1>
            {cloudConnected && (
              <button
                type="button"
                onClick={onOpenCloudModal}
                className={`inline-flex max-w-[170px] items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusConfig.badge}`}
                title={`${username ? `@${username} · ` : ''}${statusConfig.label}`}
              >
                <span className={`h-2 w-2 shrink-0 rounded-full ${statusConfig.dot}`} />
                <span className="truncate">
                  {username ? `@${username} · ` : ''}
                  {statusConfig.label}
                </span>
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {canUndo && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onUndo}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:active:bg-slate-700"
                aria-label="Urungkan perubahan terakhir"
                title="Urungkan (Undo)"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}

            {canInstallPwa && (
              <button
                type="button"
                onClick={onInstallPwa}
                className="flex h-10 items-center gap-1 rounded-xl border border-teal-300 bg-teal-50 px-2.5 text-xs font-semibold text-teal-800 active:bg-teal-100 dark:border-teal-700 dark:bg-teal-950/60 dark:text-teal-300"
                aria-label="Instal aplikasi ke layar utama"
                title="Instal sebagai aplikasi (PWA)"
              >
                <Smartphone className="h-4 w-4" />
                <span className="hidden sm:inline">Instal</span>
              </button>
            )}

            <button
              type="button"
              onClick={onCycleTheme}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 active:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:active:bg-slate-700"
              aria-label={`Tema saat ini: ${themeLabel}. Ketuk untuk mengganti`}
              title={`Tema: ${themeLabel} (ketuk untuk ganti)`}
            >
              <ThemeIcon className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onToggleLock}
              className={`flex h-10 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                isLocked
                  ? 'border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:active:bg-slate-700'
                  : 'border-amber-400 bg-amber-50 text-amber-800 active:bg-amber-100 dark:border-amber-500/70 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
              aria-label={isLocked ? 'Buka gembok kerangka' : 'Kunci kerangka tabel'}
              title={
                isLocked
                  ? 'Kerangka terkunci (ketuk untuk ubah)'
                  : 'Kerangka terbuka (ketuk untuk kunci)'
              }
            >
              {isLocked ? <Lock className="h-4 w-4" /> : <LockOpen className="h-4 w-4" />}
              <span className="hidden sm:inline">{isLocked ? 'Terkunci' : 'Edit'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenCloudModal}
              className={`relative flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                cloudConnected
                  ? 'border-teal-200 bg-teal-50 text-teal-700 active:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                  : 'border-slate-200 bg-slate-50 text-slate-600 active:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
              aria-label="Pengaturan Cloud"
              title="Akun & Sinkronisasi Cloud"
            >
              <Cloud className="h-4 w-4" />
              {cloudConnected && (
                <span
                  className={`absolute right-1.5 top-1.5 h-2 w-2 rounded-full ring-2 ring-white dark:ring-slate-900 ${statusConfig.dot}`}
                />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenExportModal}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white active:bg-teal-800 dark:bg-teal-600 dark:active:bg-teal-700"
              aria-label="Menu Ekspor dan Backup"
              title="Ekspor, WhatsApp & Backup"
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">Ekspor</span>
            </button>
          </div>
        </div>

        {/* Baris 2: Navigasi Tanggal */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPrevDate}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:active:bg-slate-700"
            aria-label="Tanggal kemarin"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={onOpenCalendar}
            className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 shadow-2xs active:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:active:bg-slate-800"
            aria-label="Buka kalender mini"
          >
            <Calendar className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <span>{formatDisplayDateShort(activeDate)}</span>
          </button>

          <button
            type="button"
            onClick={onNextDate}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:active:bg-slate-700"
            aria-label="Tanggal besok"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={onTodayDate}
            disabled={isToday}
            className={`h-10 shrink-0 rounded-xl px-3 text-xs font-semibold transition-colors ${
              isToday
                ? 'border border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-500'
                : 'border border-teal-200 bg-teal-50 text-teal-800 active:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
            }`}
          >
            Hari Ini
          </button>
        </div>

        {/* Baris 3: Cari Cepat & Salin Kemarin (dilipat otomatis di HP saat sedang mengetik sel agar tabel lega) */}
        <div className={`${compactMobile ? 'hidden sm:flex' : 'flex'} items-center gap-2`}>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari baris..."
              aria-label="Cari cepat baris"
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-8 text-sm text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-500 dark:focus:bg-slate-800"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                aria-label="Hapus pencarian"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onCopyYesterday}
            className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 active:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:active:bg-slate-700"
            title="Salin seluruh isi dari hari sebelumnya ke tanggal aktif"
          >
            <Copy className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
            <span>Salin Kemarin</span>
          </button>
        </div>
      </div>
    </header>
  );
}
