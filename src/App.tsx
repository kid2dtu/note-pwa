import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppDataState,
  BackupPayload,
  CloudConfig,
  SyncStatus,
} from './types';
import { formatDisplayDateShort, getTodayDateStr, shiftDateStr } from './utils/date';
import {
  clearCloudConfig,
  clearLocalNotesData,
  createFreshSampleState,
  generateId,
  getFilledDates,
  hasEntryContent,
  loadCloudConfig,
  loadInitialAppData,
  loadOfflineModeFlag,
  makeCellKey,
  saveCloudConfig,
  saveEntriesToStorage,
  savePendingSyncToStorage,
  saveTemplateToStorage,
  setOfflineModeFlag,
} from './utils/storage';
import {
  cloudChangePin,
  cloudLoad,
  cloudRegister,
  cloudSaveAll,
  cloudSaveEntry,
  cloudSaveTemplate,
  mergeCloudAndLocal,
} from './utils/cloudSync';
import {
  evaluateTableFormulas,
  formatCellRef,
  makeCellColorKey,
} from './utils/formula';
import {
  applyThemeMode,
  getNextThemeMode,
  getThemeLabel,
  loadThemeMode,
  saveThemeMode,
  type ThemeMode,
} from './utils/theme';
import { parseBackupFile } from './utils/exportUtils';
import { LoginScreen } from './components/LoginScreen';
import { TopBar } from './components/TopBar';
import {
  CellToolbar,
  MultiSelectToolbar,
  type SelectionNumericStats,
} from './components/CellToolbar';
import { NoteTable, type ActiveCellCoord } from './components/NoteTable';
import { DatePickerModal } from './components/DatePickerModal';
import { CloudModal } from './components/CloudModal';
import { ExportModal } from './components/ExportModal';
import { ConfirmModal } from './components/ConfirmModal';
import { Toast, type ToastMessage } from './components/Toast';

const AdminPanel = lazy(() => import('./components/AdminPanel'));

function isAdminPath(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname.replace(/\/+$/, '') === '/akuadmin';
}

type ConfirmDialogState =
  | { type: 'delete-col'; id: string; label: string }
  | { type: 'delete-row'; id: string; label: string }
  | { type: 'copy-yesterday'; yesterdayDate: string }
  | { type: 'restore-json'; payload: BackupPayload }
  | { type: 'logout-unsynced' }
  | null;

interface UndoSnapshot {
  date: string;
  entry: Record<string, string>;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface CopiedCellItem {
  dRow: number;
  dCol: number;
  rawValue: string;
  colorId: string;
}

interface CopiedCellBlock {
  items: CopiedCellItem[];
}

const SYNC_DEBOUNCE_MS = 1500;
const AUTO_POLL_INTERVAL_MS = 30000;
const FOCUS_SYNC_COOLDOWN_MS = 5000;
const MAX_UNDO_STEPS = 15;
const KEYBOARD_MODE_STORAGE_KEY = 'cth_keyboard_mode';

function loadKeyboardMode(): 'decimal' | 'text' {
  try {
    const saved = localStorage.getItem(KEYBOARD_MODE_STORAGE_KEY);
    if (saved === 'text' || saved === 'decimal') return saved;
  } catch {
    // ignore
  }
  return 'decimal';
}

function moveArrayItem<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length
  ) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export default function App() {
  if (isAdminPath()) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-[100dvh] items-center justify-center bg-slate-900 text-sm text-slate-300">
            Memuat...
          </div>
        }
      >
        <AdminPanel />
      </Suspense>
    );
  }

  return <MainApp />;
}

function MainApp() {
  const [cloudConfig, setCloudConfig] = useState<CloudConfig | null>(() => loadCloudConfig());
  const [offlineMode, setOfflineMode] = useState<boolean>(() => loadOfflineModeFlag());
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode());
  const [dataState, setDataState] = useState<AppDataState>(() => loadInitialAppData());
  const [activeDate, setActiveDate] = useState<string>(() => getTodayDateStr());
  const [isLocked, setIsLocked] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeCell, setActiveCell] = useState<ActiveCellCoord | null>(null);
  const [multiSelectMode, setMultiSelectMode] = useState<boolean>(false);
  const [selectedCellKeys, setSelectedCellKeys] = useState<Set<string>>(() => new Set());
  const [selectionAnchor, setSelectionAnchor] = useState<ActiveCellCoord | null>(null);
  const [copiedCells, setCopiedCells] = useState<CopiedCellBlock | null>(null);
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [cellInputMode, setCellInputMode] = useState<'decimal' | 'text'>(() => loadKeyboardMode());
  const [editorFocusSeq, setEditorFocusSeq] = useState<number>(0);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    typeof navigator !== 'undefined' && navigator.onLine ? 'synced' : 'offline'
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastCloudError, setLastCloudError] = useState<string | null>(null);

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const [calendarOpen, setCalendarOpen] = useState(false);
  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const dataRef = useRef<AppDataState>(dataState);
  dataRef.current = dataState;

  const cloudConfigRef = useRef<CloudConfig | null>(cloudConfig);
  cloudConfigRef.current = cloudConfig;

  const debounceTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const flushingRef = useRef<boolean>(false);
  const syncingRef = useRef<boolean>(false);
  const lastPullAtRef = useRef<number>(0);
  const lastTypingUndoRef = useRef<{ cellKey: string; at: number }>({ cellKey: '', at: 0 });

  const showToast = useCallback(
    (
      text: string,
      tone: 'info' | 'success' | 'error' = 'info',
      action?: { label: string; onClick: () => void }
    ) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({
        id: Date.now(),
        text,
        tone,
        actionLabel: action?.label,
        onAction: action
          ? () => {
              if (toastTimerRef.current !== null) {
                window.clearTimeout(toastTimerRef.current);
                toastTimerRef.current = null;
              }
              setToast(null);
              action.onClick();
            }
          : undefined,
      });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, action ? 4800 : 3200);
    },
    []
  );

  const filledDatesSet = useMemo(
    () => new Set(getFilledDates(dataState.entries)),
    [dataState.entries]
  );

  // Terapkan tema (Terang / Gelap / Otomatis) & ikuti perubahan tema perangkat real-time
  useEffect(() => {
    applyThemeMode(themeMode);
    if (themeMode !== 'system' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = () => applyThemeMode('system');
    mq.addEventListener('change', handleMediaChange);
    return () => mq.removeEventListener('change', handleMediaChange);
  }, [themeMode]);

  const handleSelectTheme = useCallback(
    (nextMode: ThemeMode) => {
      setThemeMode(nextMode);
      saveThemeMode(nextMode);
      applyThemeMode(nextMode);
      showToast(`Tema diubah ke mode ${getThemeLabel(nextMode)}.`, 'info');
    },
    [showToast]
  );

  const handleCycleTheme = useCallback(() => {
    handleSelectTheme(getNextThemeMode(themeMode));
  }, [handleSelectTheme, themeMode]);

  const handleToggleInputMode = useCallback(() => {
    setCellInputMode((prev) => {
      const next = prev === 'decimal' ? 'text' : 'decimal';
      try {
        localStorage.setItem(KEYBOARD_MODE_STORAGE_KEY, next);
      } catch {
        // ignore
      }
      showToast(
        next === 'decimal' ? 'Keyboard default: Angka (123)' : 'Keyboard default: Huruf (ABC)',
        'info'
      );
      return next;
    });
    setEditorFocusSeq((s) => s + 1);
  }, [showToast]);

  // Tangkap event instal PWA (Chrome Android / Desktop)
  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstallPrompt(null);
      showToast('Aplikasi berhasil diinstal di perangkat Anda.', 'success');
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, [showToast]);

  const handleInstallPwa = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  }, [installPrompt]);

  const handleChangeActiveDate = useCallback((nextDate: string) => {
    setActiveDate(nextDate);
    setActiveCell(null);
    setMultiSelectMode(false);
    setSelectedCellKeys(new Set());
  }, []);

  // Kirim semua perubahan di antrean pendingSync ke Cloud (bebas race condition)
  const flushPendingSync = useCallback(
    async (configOverride?: CloudConfig, options?: { keepalive?: boolean }) => {
      const cfg = configOverride ?? cloudConfigRef.current;
      if (!cfg) return;

      const pending = dataRef.current.pendingSync;
      if (!pending.template && pending.dates.length === 0) {
        setSyncStatus(navigator.onLine ? 'synced' : 'offline');
        return;
      }

      if (!navigator.onLine) {
        setSyncStatus('offline');
        return;
      }

      if (flushingRef.current) return;
      flushingRef.current = true;
      setSyncStatus('saving');

      let needsFollowUp = false;

      try {
        if (dataRef.current.pendingSync.template) {
          const snapshotTemplate = dataRef.current.template;
          const snapshotTs = dataRef.current.templateUpdatedAt || Date.now();
          await cloudSaveTemplate(cfg, snapshotTemplate, snapshotTs, options);

          const latest = dataRef.current;
          const nextPending = {
            ...latest.pendingSync,
            template: latest.templateUpdatedAt === snapshotTs ? false : latest.pendingSync.template,
          };
          savePendingSyncToStorage(nextPending);
          dataRef.current = { ...latest, pendingSync: nextPending };
          setDataState((prev) => ({
            ...prev,
            pendingSync: {
              ...prev.pendingSync,
              template: prev.templateUpdatedAt === snapshotTs ? false : prev.pendingSync.template,
            },
          }));
        }

        const datesToPush = [...dataRef.current.pendingSync.dates];
        for (const date of datesToPush) {
          const snapshotEntry = dataRef.current.entries[date] ?? {};
          const snapshotTs = dataRef.current.entriesUpdatedAt[date] || Date.now();
          await cloudSaveEntry(cfg, date, snapshotEntry, snapshotTs, options);

          const latest = dataRef.current;
          const stillSame = (latest.entriesUpdatedAt[date] || 0) === snapshotTs;
          const nextPending = {
            ...latest.pendingSync,
            dates: stillSame
              ? latest.pendingSync.dates.filter((d) => d !== date)
              : latest.pendingSync.dates,
          };
          savePendingSyncToStorage(nextPending);
          dataRef.current = { ...latest, pendingSync: nextPending };
          setDataState((prev) => ({
            ...prev,
            pendingSync: {
              ...prev.pendingSync,
              dates:
                (prev.entriesUpdatedAt[date] || 0) === snapshotTs
                  ? prev.pendingSync.dates.filter((d) => d !== date)
                  : prev.pendingSync.dates,
            },
          }));
        }

        setLastCloudError(null);
        const remaining = dataRef.current.pendingSync;
        if (remaining.template || remaining.dates.length > 0) {
          needsFollowUp = true;
          setSyncStatus('saving');
        } else {
          setSyncStatus('synced');
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Gagal mengirim perubahan ke Cloud.';
        setLastCloudError(message);
        setSyncStatus('offline');
        if (/pin|url|deploy|server cloud|akun/i.test(message)) {
          showToast(message, 'error');
        }
      } finally {
        flushingRef.current = false;
        if (needsFollowUp && !options?.keepalive && navigator.onLine && cloudConfigRef.current) {
          if (debounceTimerRef.current !== null) {
            window.clearTimeout(debounceTimerRef.current);
          }
          debounceTimerRef.current = window.setTimeout(() => {
            debounceTimerRef.current = null;
            void flushPendingSync();
          }, 500);
        }
      }
    },
    [showToast]
  );

  // Jadwalkan auto-sync dengan debounce 1,5 detik
  const scheduleDebouncedSync = useCallback(() => {
    if (!cloudConfigRef.current) return;

    if (!navigator.onLine) {
      setSyncStatus('offline');
      return;
    }

    setSyncStatus('saving');
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void flushPendingSync();
    }, SYNC_DEBOUNCE_MS);
  }, [flushPendingSync]);

  // Sinkronisasi penuh: load dari Cloud -> merge berdasarkan updatedAt -> push yang lebih baru
  const syncFullWithCloud = useCallback(
    async (
      cfg: CloudConfig,
      options?: { silent?: boolean; replaceLocal?: boolean }
    ): Promise<boolean> => {
      if (!navigator.onLine) {
        const msg = 'Perangkat sedang offline. Sambungkan internet untuk sinkronisasi Cloud.';
        setSyncStatus('offline');
        setLastCloudError(msg);
        if (!options?.silent) showToast(msg, 'error');
        return false;
      }

      if (syncingRef.current) return false;
      syncingRef.current = true;
      setIsSyncing(true);
      if (!options?.silent) {
        setSyncStatus('saving');
      }
      setLastCloudError(null);

      try {
        const cloudResp = await cloudLoad(cfg);
        lastPullAtRef.current = Date.now();

        const baseLocal: AppDataState = options?.replaceLocal
          ? {
              template: { columns: [], rows: [] },
              templateUpdatedAt: 0,
              entries: {},
              entriesUpdatedAt: {},
              pendingSync: { template: false, dates: [] },
            }
          : dataRef.current;

        const mergeResult = mergeCloudAndLocal(baseLocal, cloudResp);

        if (mergeResult.cloudIsEmpty) {
          const now = Date.now();
          const hasAnyLocal =
            baseLocal.template.columns.length > 0 ||
            baseLocal.template.rows.length > 0 ||
            Object.keys(baseLocal.entries).length > 0;

          const seedState = hasAnyLocal ? mergeResult.merged : createFreshSampleState();
          const finalState: AppDataState = {
            ...seedState,
            templateUpdatedAt: seedState.templateUpdatedAt > 1 ? seedState.templateUpdatedAt : now,
            pendingSync: { template: false, dates: [] },
          };

          await cloudSaveAll(cfg, finalState.template, finalState.entries, now);

          saveTemplateToStorage(finalState.template, finalState.templateUpdatedAt);
          saveEntriesToStorage(finalState.entries, finalState.entriesUpdatedAt);
          savePendingSyncToStorage(finalState.pendingSync);
          setDataState(finalState);
          dataRef.current = finalState;
        } else {
          const mergedState = mergeResult.merged;
          saveTemplateToStorage(mergedState.template, mergedState.templateUpdatedAt);
          saveEntriesToStorage(mergedState.entries, mergedState.entriesUpdatedAt);
          savePendingSyncToStorage(mergedState.pendingSync);
          setDataState(mergedState);
          dataRef.current = mergedState;

          if (mergeResult.pushTemplate) {
            const pushedTplTs = mergedState.templateUpdatedAt || Date.now();
            await cloudSaveTemplate(cfg, mergedState.template, pushedTplTs);
            const latest = dataRef.current;
            const nextPending = {
              ...latest.pendingSync,
              template:
                latest.templateUpdatedAt === pushedTplTs ? false : latest.pendingSync.template,
            };
            savePendingSyncToStorage(nextPending);
            dataRef.current = { ...latest, pendingSync: nextPending };
            setDataState((prev) => ({
              ...prev,
              pendingSync: {
                ...prev.pendingSync,
                template:
                  prev.templateUpdatedAt === pushedTplTs ? false : prev.pendingSync.template,
              },
            }));
          }
          for (const date of mergeResult.pushDates) {
            const pushedDateTs = mergedState.entriesUpdatedAt[date] || Date.now();
            await cloudSaveEntry(cfg, date, mergedState.entries[date] ?? {}, pushedDateTs);
            const latest = dataRef.current;
            const stillSame = (latest.entriesUpdatedAt[date] || 0) === pushedDateTs;
            const nextPending = {
              ...latest.pendingSync,
              dates: stillSame
                ? latest.pendingSync.dates.filter((d) => d !== date)
                : latest.pendingSync.dates,
            };
            savePendingSyncToStorage(nextPending);
            dataRef.current = { ...latest, pendingSync: nextPending };
            setDataState((prev) => ({
              ...prev,
              pendingSync: {
                ...prev.pendingSync,
                dates:
                  (prev.entriesUpdatedAt[date] || 0) === pushedDateTs
                    ? prev.pendingSync.dates.filter((d) => d !== date)
                    : prev.pendingSync.dates,
              },
            }));
          }
        }

        const stillPending =
          dataRef.current.pendingSync.template || dataRef.current.pendingSync.dates.length > 0;
        setSyncStatus(stillPending ? 'saving' : 'synced');
        setLastCloudError(null);
        return true;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Sinkronisasi Cloud gagal.';
        setLastCloudError(message);
        setSyncStatus('offline');
        if (!options?.silent) {
          showToast(message, 'error');
        } else if (/pin|url|deploy|server cloud|akun/i.test(message)) {
          showToast(message, 'error');
        }
        return false;
      } finally {
        syncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [showToast]
  );

  // Sinkron otomatis saat aplikasi dibuka jika sudah punya sesi Cloud & online
  useEffect(() => {
    const initialCfg = cloudConfigRef.current;
    if (!initialCfg) return;

    if (navigator.onLine) {
      void syncFullWithCloud(initialCfg, { silent: true });
    } else {
      setSyncStatus('offline');
    }
  }, [syncFullWithCloud]);

  // Sinkronisasi otomatis dua arah:
  // 1. Saat kembali online
  // 2. Saat kembali membuka aplikasi / fokus tab (pull otomatis)
  // 3. Saat minimize/tutup aplikasi (flush segera dengan keepalive)
  // 4. Polling berkala ringan tiap 30 detik saat layar aktif & online
  useEffect(() => {
    const runBackgroundRefresh = () => {
      const cfg = cloudConfigRef.current;
      if (!cfg || !navigator.onLine) return;
      const pending = dataRef.current.pendingSync;
      if (pending.template || pending.dates.length > 0) {
        void flushPendingSync(cfg);
        return;
      }
      if (Date.now() - lastPullAtRef.current >= FOCUS_SYNC_COOLDOWN_MS) {
        void syncFullWithCloud(cfg, { silent: true });
      }
    };

    const flushOnHide = () => {
      const cfg = cloudConfigRef.current;
      if (!cfg || !navigator.onLine) return;
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const pending = dataRef.current.pendingSync;
      if (pending.template || pending.dates.length > 0) {
        void flushPendingSync(cfg, { keepalive: true });
      }
    };

    const handleOnline = () => {
      const cfg = cloudConfigRef.current;
      if (!cfg) return;
      const pending = dataRef.current.pendingSync;
      if (pending.template || pending.dates.length > 0) {
        void flushPendingSync(cfg);
      } else {
        void syncFullWithCloud(cfg, { silent: true });
      }
    };

    const handleOffline = () => {
      if (cloudConfigRef.current) {
        setSyncStatus('offline');
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        runBackgroundRefresh();
      } else {
        flushOnHide();
      }
    };

    const handleFocus = () => {
      runBackgroundRefresh();
    };

    const pollTimer = window.setInterval(() => {
      const cfg = cloudConfigRef.current;
      if (!cfg || !navigator.onLine || document.visibilityState !== 'visible') return;
      const pending = dataRef.current.pendingSync;
      if (pending.template || pending.dates.length > 0) {
        void flushPendingSync(cfg);
      } else {
        void syncFullWithCloud(cfg, { silent: true });
      }
    }, AUTO_POLL_INTERVAL_MS);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('pagehide', flushOnHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(pollTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('pagehide', flushOnHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [flushPendingSync, syncFullWithCloud]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) window.clearTimeout(debounceTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // --- Autentikasi Login / Daftar / Logout ---
  const handleLoginFromScreen = useCallback(
    async (newConfig: CloudConfig) => {
      const ok = await syncFullWithCloud(newConfig, { replaceLocal: true });
      if (ok) {
        saveCloudConfig(newConfig);
        setCloudConfig(newConfig);
        cloudConfigRef.current = newConfig;
        setOfflineMode(false);
        setActiveCell(null);
        showToast(`Selamat datang, @${newConfig.username}!`, 'success');
      }
    },
    [showToast, syncFullWithCloud]
  );

  const handleRegisterFromScreen = useCallback(
    async (newConfig: CloudConfig) => {
      if (!navigator.onLine) {
        const msg = 'Perangkat sedang offline. Sambungkan internet untuk mendaftar akun baru.';
        setLastCloudError(msg);
        showToast(msg, 'error');
        return;
      }

      setIsSyncing(true);
      setLastCloudError(null);
      try {
        await cloudRegister(newConfig);
        const freshState = createFreshSampleState();
        const now = Date.now();
        const seededState: AppDataState = {
          ...freshState,
          templateUpdatedAt: now,
          pendingSync: { template: false, dates: [] },
        };
        await cloudSaveAll(newConfig, seededState.template, seededState.entries, now);

        saveTemplateToStorage(seededState.template, seededState.templateUpdatedAt);
        saveEntriesToStorage(seededState.entries, seededState.entriesUpdatedAt);
        savePendingSyncToStorage(seededState.pendingSync);
        setDataState(seededState);
        dataRef.current = seededState;

        saveCloudConfig(newConfig);
        setCloudConfig(newConfig);
        cloudConfigRef.current = newConfig;
        setOfflineMode(false);
        setSyncStatus('synced');
        lastPullAtRef.current = Date.now();
        showToast(`Akun @${newConfig.username} berhasil dibuat!`, 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Pendaftaran akun gagal.';
        setLastCloudError(msg);
        showToast(msg, 'error');
      } finally {
        setIsSyncing(false);
      }
    },
    [showToast]
  );

  const handleLoginFromModal = useCallback(
    async (newConfig: CloudConfig, mode: 'login' | 'register') => {
      if (mode === 'register') {
        if (!navigator.onLine) {
          const msg = 'Perangkat sedang offline. Sambungkan internet untuk mendaftar akun.';
          setLastCloudError(msg);
          showToast(msg, 'error');
          return;
        }
        setIsSyncing(true);
        setLastCloudError(null);
        try {
          await cloudRegister(newConfig);
          const now = Date.now();
          const currentLocal = dataRef.current;
          await cloudSaveAll(newConfig, currentLocal.template, currentLocal.entries, now);
          const cleanPending = { template: false, dates: [] };
          savePendingSyncToStorage(cleanPending);
          setDataState((prev) => ({
            ...prev,
            templateUpdatedAt: now,
            pendingSync: cleanPending,
          }));
          saveCloudConfig(newConfig);
          setCloudConfig(newConfig);
          cloudConfigRef.current = newConfig;
          setOfflineMode(false);
          setSyncStatus('synced');
          lastPullAtRef.current = Date.now();
          setCloudModalOpen(false);
          showToast(`Akun @${newConfig.username} terdaftar & data tersinkron.`, 'success');
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Pendaftaran akun gagal.';
          setLastCloudError(msg);
          showToast(msg, 'error');
        } finally {
          setIsSyncing(false);
        }
        return;
      }

      const ok = await syncFullWithCloud(newConfig, { replaceLocal: false });
      if (ok) {
        saveCloudConfig(newConfig);
        setCloudConfig(newConfig);
        cloudConfigRef.current = newConfig;
        setOfflineMode(false);
        setCloudModalOpen(false);
        showToast(`Terhubung ke akun @${newConfig.username}.`, 'success');
      }
    },
    [showToast, syncFullWithCloud]
  );

  const handleUseOfflineMode = useCallback(() => {
    setOfflineModeFlag(true);
    setOfflineMode(true);
    setLastCloudError(null);
    if (
      dataRef.current.template.columns.length === 0 &&
      dataRef.current.template.rows.length === 0
    ) {
      const fresh = createFreshSampleState();
      setDataState(fresh);
      dataRef.current = fresh;
    }
    showToast('Masuk dalam Mode Offline Lokal.', 'info');
  }, [showToast]);

  const executeLogout = useCallback(async () => {
    const cfg = cloudConfigRef.current;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    // Pastikan perubahan terakhir terkirim sebelum logout jika sedang online
    if (cfg && navigator.onLine) {
      const pending = dataRef.current.pendingSync;
      if (pending.template || pending.dates.length > 0) {
        await flushPendingSync(cfg);
      }
    }

    clearCloudConfig();
    clearLocalNotesData();
    setOfflineModeFlag(false);

    setCloudConfig(null);
    cloudConfigRef.current = null;
    setOfflineMode(false);
    setLastCloudError(null);
    setActiveCell(null);
    setMultiSelectMode(false);
    setSelectedCellKeys(new Set());
    setUndoStack([]);
    setSearchQuery('');
    setCloudModalOpen(false);

    const emptyState: AppDataState = {
      template: { columns: [], rows: [] },
      templateUpdatedAt: 0,
      entries: {},
      entriesUpdatedAt: {},
      pendingSync: { template: false, dates: [] },
    };
    setDataState(emptyState);
    dataRef.current = emptyState;
    showToast('Anda telah keluar dari akun.', 'info');
  }, [flushPendingSync, showToast]);

  const handleLogout = useCallback(async () => {
    const pending = dataRef.current.pendingSync;
    const hasUnsynced = pending.template || pending.dates.length > 0;
    if (cloudConfigRef.current && !navigator.onLine && hasUnsynced) {
      setConfirmDialog({ type: 'logout-unsynced' });
      return;
    }
    await executeLogout();
  }, [executeLogout]);

  const handleChangeCloudPin = useCallback(
    async (oldPin: string, newPin: string): Promise<boolean> => {
      const cfg = cloudConfigRef.current;
      if (!cfg) return false;

      if (!navigator.onLine) {
        const msg = 'Perangkat sedang offline. Sambungkan internet untuk mengubah PIN Cloud.';
        setLastCloudError(msg);
        showToast(msg, 'error');
        return false;
      }

      setLastCloudError(null);
      try {
        await cloudChangePin({ url: cfg.url, username: cfg.username, pin: oldPin }, newPin);
        const updatedConfig: CloudConfig = { ...cfg, pin: newPin };
        saveCloudConfig(updatedConfig);
        setCloudConfig(updatedConfig);
        cloudConfigRef.current = updatedConfig;
        showToast('PIN akun berhasil diubah.', 'success');
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal mengubah PIN.';
        setLastCloudError(message);
        showToast(message, 'error');
        return false;
      }
    },
    [showToast]
  );

  // --- Handler Perubahan Data Laci 1 (Template) ---
  const updateTemplate = useCallback(
    (updater: (prev: AppDataState['template']) => AppDataState['template']) => {
      const now = Date.now();
      setDataState((prev) => {
        const nextTemplate = updater(prev.template);
        const nextPending = cloudConfigRef.current
          ? { ...prev.pendingSync, template: true }
          : prev.pendingSync;

        saveTemplateToStorage(nextTemplate, now);
        if (cloudConfigRef.current) {
          savePendingSyncToStorage(nextPending);
        }

        const nextState: AppDataState = {
          ...prev,
          template: nextTemplate,
          templateUpdatedAt: now,
          pendingSync: nextPending,
        };
        dataRef.current = nextState;
        return nextState;
      });
      scheduleDebouncedSync();
    },
    [scheduleDebouncedSync]
  );

  const handleColumnLabelChange = useCallback(
    (colId: string, label: string) => {
      updateTemplate((tpl) => ({
        ...tpl,
        columns: tpl.columns.map((c) => (c.id === colId ? { ...c, label } : c)),
      }));
    },
    [updateTemplate]
  );

  const handleRowLabelChange = useCallback(
    (rowId: string, label: string) => {
      updateTemplate((tpl) => ({
        ...tpl,
        rows: tpl.rows.map((r) => (r.id === rowId ? { ...r, label } : r)),
      }));
    },
    [updateTemplate]
  );

  const handleAddColumn = useCallback(() => {
    updateTemplate((tpl) => ({
      ...tpl,
      columns: [
        ...tpl.columns,
        { id: generateId('col'), label: `Kolom ${tpl.columns.length + 1}` },
      ],
    }));
  }, [updateTemplate]);

  const handleAddRow = useCallback(() => {
    updateTemplate((tpl) => ({
      ...tpl,
      rows: [
        ...tpl.rows,
        { id: generateId('row'), label: `Baris ${tpl.rows.length + 1}` },
      ],
    }));
  }, [updateTemplate]);

  const handleMoveColumn = useCallback(
    (fromIndex: number, toIndex: number) => {
      updateTemplate((tpl) => ({
        ...tpl,
        columns: moveArrayItem(tpl.columns, fromIndex, toIndex),
      }));
    },
    [updateTemplate]
  );

  const handleMoveRow = useCallback(
    (fromIndex: number, toIndex: number) => {
      updateTemplate((tpl) => ({
        ...tpl,
        rows: moveArrayItem(tpl.rows, fromIndex, toIndex),
      }));
    },
    [updateTemplate]
  );

  // --- Riwayat Undo (Urungkan) ---
  const pushUndoSnapshot = useCallback((date: string) => {
    const prevEntry = { ...(dataRef.current.entries[date] ?? {}) };
    setUndoStack((prev) => {
      const next = [...prev, { date, entry: prevEntry }];
      return next.length > MAX_UNDO_STEPS ? next.slice(next.length - MAX_UNDO_STEPS) : next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const snapshot = prev[prev.length - 1];
      const nextStack = prev.slice(0, -1);

      const now = Date.now();
      setDataState((curr) => {
        const nextEntries = { ...curr.entries, [snapshot.date]: { ...snapshot.entry } };
        const nextEntriesUpdatedAt = { ...curr.entriesUpdatedAt, [snapshot.date]: now };
        const nextPending = cloudConfigRef.current
          ? {
              ...curr.pendingSync,
              dates: curr.pendingSync.dates.includes(snapshot.date)
                ? curr.pendingSync.dates
                : [...curr.pendingSync.dates, snapshot.date],
            }
          : curr.pendingSync;

        saveEntriesToStorage(nextEntries, nextEntriesUpdatedAt);
        if (cloudConfigRef.current) {
          savePendingSyncToStorage(nextPending);
        }

        const nextState: AppDataState = {
          ...curr,
          entries: nextEntries,
          entriesUpdatedAt: nextEntriesUpdatedAt,
          pendingSync: nextPending,
        };
        dataRef.current = nextState;
        return nextState;
      });

      if (snapshot.date !== activeDate) {
        setActiveDate(snapshot.date);
      }
      scheduleDebouncedSync();
      showToast('Perubahan terakhir berhasil diurungkan.', 'info');
      return nextStack;
    });
  }, [activeDate, scheduleDebouncedSync, showToast]);

  // --- Handler Perubahan Data Laci 2 (Catatan Harian & Warna Sel) ---
  const updateDateEntryBatch = useCallback(
    (patch: Record<string, string | null>, options?: { recordUndo?: boolean }) => {
      const entriesToApply = Object.entries(patch);
      if (entriesToApply.length === 0) return;

      if (options?.recordUndo) {
        pushUndoSnapshot(activeDate);
      }

      const now = Date.now();
      const targetDate = activeDate;

      setDataState((prev) => {
        const prevDateEntry = prev.entries[targetDate] ?? {};
        const nextDateEntry = { ...prevDateEntry };

        for (const [entryKey, value] of entriesToApply) {
          if (value === null || value === '') {
            if (entryKey.startsWith('__bg__')) {
              delete nextDateEntry[entryKey];
            } else {
              nextDateEntry[entryKey] = '';
            }
          } else {
            nextDateEntry[entryKey] = value;
          }
        }

        const nextEntries = { ...prev.entries, [targetDate]: nextDateEntry };
        const nextEntriesUpdatedAt = { ...prev.entriesUpdatedAt, [targetDate]: now };

        const nextPending = cloudConfigRef.current
          ? {
              ...prev.pendingSync,
              dates: prev.pendingSync.dates.includes(targetDate)
                ? prev.pendingSync.dates
                : [...prev.pendingSync.dates, targetDate],
            }
          : prev.pendingSync;

        const savedOk = saveEntriesToStorage(nextEntries, nextEntriesUpdatedAt);
        if (!savedOk) {
          showToast('Penyimpanan browser penuh. Cadangkan data lewat menu Ekspor.', 'error');
        }
        if (cloudConfigRef.current) {
          savePendingSyncToStorage(nextPending);
        }

        const nextState: AppDataState = {
          ...prev,
          entries: nextEntries,
          entriesUpdatedAt: nextEntriesUpdatedAt,
          pendingSync: nextPending,
        };
        dataRef.current = nextState;
        return nextState;
      });
      scheduleDebouncedSync();
    },
    [activeDate, pushUndoSnapshot, scheduleDebouncedSync, showToast]
  );

  const handleCellChange = useCallback(
    (rowId: string, colId: string, value: string) => {
      const key = makeCellKey(rowId, colId);
      const now = Date.now();
      const shouldSnapshot =
        lastTypingUndoRef.current.cellKey !== `${activeDate}:${key}` ||
        now - lastTypingUndoRef.current.at > 1500;
      lastTypingUndoRef.current = { cellKey: `${activeDate}:${key}`, at: now };
      updateDateEntryBatch({ [key]: value }, { recordUndo: shouldSnapshot });
    },
    [activeDate, updateDateEntryBatch]
  );

  const handleCellColorChange = useCallback(
    (rowId: string, colId: string, colorId: string) => {
      updateDateEntryBatch(
        { [makeCellColorKey(rowId, colId)]: colorId || null },
        { recordUndo: true }
      );
    },
    [updateDateEntryBatch]
  );

  // Navigasi cepat sel aktif (↓ / → / Enter / Tab) mengikuti baris yang sedang tampil
  const handleStepCell = useCallback(
    (dRow: number, dCol: number) => {
      if (!activeCell) return;
      const tpl = dataRef.current.template;
      const q = searchQuery.trim().toLowerCase();
      const rows = q ? tpl.rows.filter((r) => r.label.toLowerCase().includes(q)) : tpl.rows;
      const cols = tpl.columns;
      if (rows.length === 0 || cols.length === 0) return;

      const curR = rows.findIndex((r) => r.id === activeCell.rowId);
      const curC = cols.findIndex((c) => c.id === activeCell.colId);
      if (curR === -1 || curC === -1) return;

      let nextR = curR + dRow;
      let nextC = curC + dCol;

      if (dCol !== 0) {
        if (nextC >= cols.length) {
          nextC = 0;
          nextR = Math.min(rows.length - 1, curR + 1);
        } else if (nextC < 0) {
          nextC = cols.length - 1;
          nextR = Math.max(0, curR - 1);
        }
      } else {
        nextR = Math.max(0, Math.min(rows.length - 1, nextR));
      }

      setActiveCell({ rowId: rows[nextR].id, colId: cols[nextC].id });
    },
    [activeCell, searchQuery]
  );

  // --- Pilih Beberapa Sel (Multi-Select, Salin, Tempel, Hapus, Warna) ---
  const handleExitMultiSelect = useCallback(() => {
    setMultiSelectMode(false);
    setSelectedCellKeys(new Set());
  }, []);

  const handleStartMultiSelect = useCallback(
    (coord: ActiveCellCoord) => {
      const next = new Set<string>();
      if (activeCell) {
        next.add(makeCellKey(activeCell.rowId, activeCell.colId));
      }
      next.add(makeCellKey(coord.rowId, coord.colId));
      setActiveCell(null);
      setMultiSelectMode(true);
      setSelectedCellKeys(next);
      setSelectionAnchor(coord);
    },
    [activeCell]
  );

  const handleToggleSelectCell = useCallback((coord: ActiveCellCoord) => {
    const key = makeCellKey(coord.rowId, coord.colId);
    setSelectedCellKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
    setSelectionAnchor(coord);
  }, []);

  const handleSelectRangeTo = useCallback(
    (target: ActiveCellCoord) => {
      const tpl = dataRef.current.template;
      const anchor = selectionAnchor ?? activeCell ?? target;
      const r1 = tpl.rows.findIndex((r) => r.id === anchor.rowId);
      const c1 = tpl.columns.findIndex((c) => c.id === anchor.colId);
      const r2 = tpl.rows.findIndex((r) => r.id === target.rowId);
      const c2 = tpl.columns.findIndex((c) => c.id === target.colId);
      if (r1 === -1 || c1 === -1 || r2 === -1 || c2 === -1) return;

      const rStart = Math.min(r1, r2);
      const rEnd = Math.max(r1, r2);
      const cStart = Math.min(c1, c2);
      const cEnd = Math.max(c1, c2);

      const next = new Set<string>();
      for (let r = rStart; r <= rEnd; r++) {
        for (let c = cStart; c <= cEnd; c++) {
          next.add(makeCellKey(tpl.rows[r].id, tpl.columns[c].id));
        }
      }
      setActiveCell(null);
      setMultiSelectMode(true);
      setSelectedCellKeys(next);
      setSelectionAnchor(anchor);
    },
    [activeCell, selectionAnchor]
  );

  const handleSelectAllVisibleCells = useCallback(() => {
    const tpl = dataRef.current.template;
    const q = searchQuery.trim().toLowerCase();
    const rows = q ? tpl.rows.filter((r) => r.label.toLowerCase().includes(q)) : tpl.rows;
    const next = new Set<string>();
    for (const r of rows) {
      for (const c of tpl.columns) {
        next.add(makeCellKey(r.id, c.id));
      }
    }
    setMultiSelectMode(true);
    setActiveCell(null);
    setSelectedCellKeys(next);
  }, [searchQuery]);

  const handleCopySelectedCells = useCallback(() => {
    if (selectedCellKeys.size === 0) return;
    const tpl = dataRef.current.template;
    const dateEntry = dataRef.current.entries[activeDate] ?? {};
    const evaluated = evaluateTableFormulas(tpl, dateEntry);

    const coords: Array<{
      r: number;
      c: number;
      rawValue: string;
      displayValue: string;
      colorId: string;
    }> = [];

    for (let r = 0; r < tpl.rows.length; r++) {
      for (let c = 0; c < tpl.columns.length; c++) {
        const key = makeCellKey(tpl.rows[r].id, tpl.columns[c].id);
        if (!selectedCellKeys.has(key)) continue;
        const evalCell = evaluated.get(key);
        coords.push({
          r,
          c,
          rawValue: evalCell?.raw ?? '',
          displayValue: evalCell?.display ?? '',
          colorId: dateEntry[makeCellColorKey(tpl.rows[r].id, tpl.columns[c].id)] ?? '',
        });
      }
    }

    if (coords.length === 0) return;

    const minR = Math.min(...coords.map((x) => x.r));
    const maxR = Math.max(...coords.map((x) => x.r));
    const minC = Math.min(...coords.map((x) => x.c));
    const maxC = Math.max(...coords.map((x) => x.c));

    const items: CopiedCellItem[] = coords.map((x) => ({
      dRow: x.r - minR,
      dCol: x.c - minC,
      rawValue: x.rawValue,
      colorId: x.colorId,
    }));
    setCopiedCells({ items });

    // Salin juga ke clipboard sistem dalam format TSV (bisa langsung ditempel ke Excel/WA)
    const grid = new Map<string, string>(coords.map((x) => [`${x.r}:${x.c}`, x.displayValue]));
    const lines: string[] = [];
    for (let r = minR; r <= maxR; r++) {
      const cols: string[] = [];
      for (let c = minC; c <= maxC; c++) {
        cols.push(grid.get(`${r}:${c}`) ?? '');
      }
      lines.push(cols.join('\t'));
    }
    const tsv = lines.join('\n');
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(tsv).catch(() => {});
    }

    setMultiSelectMode(false);
    setSelectedCellKeys(new Set());
    showToast(
      `${items.length} sel disalin. Ketuk sel tujuan lalu tekan Tempel.`,
      'success'
    );
  }, [activeDate, selectedCellKeys, showToast]);

  const pasteBlockAtCoord = useCallback(
    (anchor: ActiveCellCoord) => {
      if (!copiedCells || copiedCells.items.length === 0) return;
      const tpl = dataRef.current.template;
      const startR = tpl.rows.findIndex((r) => r.id === anchor.rowId);
      const startC = tpl.columns.findIndex((c) => c.id === anchor.colId);
      if (startR === -1 || startC === -1) return;

      const patch: Record<string, string | null> = {};
      let pastedCount = 0;

      for (const item of copiedCells.items) {
        const targetRow = tpl.rows[startR + item.dRow];
        const targetCol = tpl.columns[startC + item.dCol];
        if (!targetRow || !targetCol) continue;
        patch[makeCellKey(targetRow.id, targetCol.id)] = item.rawValue;
        patch[makeCellColorKey(targetRow.id, targetCol.id)] = item.colorId || null;
        pastedCount++;
      }

      if (pastedCount > 0) {
        updateDateEntryBatch(patch, { recordUndo: true });
        showToast(`${pastedCount} sel berhasil ditempel.`, 'success', {
          label: 'Urungkan',
          onClick: handleUndo,
        });
      }
    },
    [copiedCells, handleUndo, showToast, updateDateEntryBatch]
  );

  const handlePasteToSelected = useCallback(() => {
    if (!copiedCells || copiedCells.items.length === 0 || selectedCellKeys.size === 0) return;
    const tpl = dataRef.current.template;

    // Jika hanya menyalin 1 sel, tempel ke semua sel yang sedang dipilih
    if (copiedCells.items.length === 1) {
      const single = copiedCells.items[0];
      const patch: Record<string, string | null> = {};
      let count = 0;
      for (const r of tpl.rows) {
        for (const c of tpl.columns) {
          const key = makeCellKey(r.id, c.id);
          if (!selectedCellKeys.has(key)) continue;
          patch[key] = single.rawValue;
          patch[makeCellColorKey(r.id, c.id)] = single.colorId || null;
          count++;
        }
      }
      if (count > 0) {
        updateDateEntryBatch(patch, { recordUndo: true });
        showToast(`${count} sel berhasil ditempel.`, 'success', {
          label: 'Urungkan',
          onClick: handleUndo,
        });
      }
      return;
    }

    // Jika menyalin banyak sel, tempel mulai dari sel terpilih paling kiri-atas
    let topRow = Infinity;
    let leftCol = Infinity;
    for (let r = 0; r < tpl.rows.length; r++) {
      for (let c = 0; c < tpl.columns.length; c++) {
        if (selectedCellKeys.has(makeCellKey(tpl.rows[r].id, tpl.columns[c].id))) {
          if (r < topRow) topRow = r;
          if (c < leftCol) leftCol = c;
        }
      }
    }
    if (Number.isFinite(topRow) && Number.isFinite(leftCol)) {
      pasteBlockAtCoord({
        rowId: tpl.rows[topRow].id,
        colId: tpl.columns[leftCol].id,
      });
    }
  }, [copiedCells, handleUndo, pasteBlockAtCoord, selectedCellKeys, showToast, updateDateEntryBatch]);

  const handleClearSelectedCells = useCallback(() => {
    if (selectedCellKeys.size === 0) return;
    const patch: Record<string, string | null> = {};
    for (const key of selectedCellKeys) {
      patch[key] = '';
    }
    const count = selectedCellKeys.size;
    updateDateEntryBatch(patch, { recordUndo: true });
    showToast(`Isi ${count} sel dihapus.`, 'info', {
      label: 'Urungkan',
      onClick: handleUndo,
    });
  }, [handleUndo, selectedCellKeys, showToast, updateDateEntryBatch]);

  const handleColorSelectedCells = useCallback(
    (colorId: string) => {
      if (selectedCellKeys.size === 0) return;
      const patch: Record<string, string | null> = {};
      for (const key of selectedCellKeys) {
        patch[`__bg__${key}`] = colorId || null;
      }
      updateDateEntryBatch(patch, { recordUndo: true });
    },
    [selectedCellKeys, updateDateEntryBatch]
  );

  // Pintasan keyboard desktop global (Ctrl+Z Undo & aksi Multi-Select)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (undoStack.length > 0) {
          e.preventDefault();
          handleUndo();
        }
        return;
      }

      if (!multiSelectMode) return;
      if (e.key === 'Escape') {
        handleExitMultiSelect();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleClearSelectedCells();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleCopySelectedCells();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && copiedCells) {
        e.preventDefault();
        handlePasteToSelected();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    copiedCells,
    handleClearSelectedCells,
    handleCopySelectedCells,
    handleExitMultiSelect,
    handlePasteToSelected,
    handleUndo,
    multiSelectMode,
    undoStack.length,
  ]);

  // --- Salin Kemarin ---
  const executeCopyFromDate = useCallback(
    (sourceDate: string) => {
      const sourceEntry = dataRef.current.entries[sourceDate];
      if (!sourceEntry) return;
      pushUndoSnapshot(activeDate);
      const now = Date.now();
      const targetDate = activeDate;

      setDataState((prev) => {
        const cloned = { ...sourceEntry };
        const nextEntries = { ...prev.entries, [targetDate]: cloned };
        const nextEntriesUpdatedAt = { ...prev.entriesUpdatedAt, [targetDate]: now };
        const nextPending = cloudConfigRef.current
          ? {
              ...prev.pendingSync,
              dates: prev.pendingSync.dates.includes(targetDate)
                ? prev.pendingSync.dates
                : [...prev.pendingSync.dates, targetDate],
            }
          : prev.pendingSync;

        saveEntriesToStorage(nextEntries, nextEntriesUpdatedAt);
        if (cloudConfigRef.current) {
          savePendingSyncToStorage(nextPending);
        }

        const nextState: AppDataState = {
          ...prev,
          entries: nextEntries,
          entriesUpdatedAt: nextEntriesUpdatedAt,
          pendingSync: nextPending,
        };
        dataRef.current = nextState;
        return nextState;
      });

      scheduleDebouncedSync();
      showToast(`Catatan dari ${formatDisplayDateShort(sourceDate)} disalin.`, 'success', {
        label: 'Urungkan',
        onClick: handleUndo,
      });
    },
    [activeDate, handleUndo, pushUndoSnapshot, scheduleDebouncedSync, showToast]
  );

  const handleCopyYesterdayClick = useCallback(() => {
    const yesterdayDate = shiftDateStr(activeDate, -1);
    const yesterdayEntry = dataRef.current.entries[yesterdayDate];

    if (!hasEntryContent(yesterdayEntry)) {
      showToast(
        `Catatan kemarin (${formatDisplayDateShort(yesterdayDate)}) masih kosong.`,
        'info'
      );
      return;
    }

    const activeEntry = dataRef.current.entries[activeDate];
    if (hasEntryContent(activeEntry)) {
      setConfirmDialog({ type: 'copy-yesterday', yesterdayDate });
    } else {
      executeCopyFromDate(yesterdayDate);
    }
  }, [activeDate, executeCopyFromDate, showToast]);

  // --- Restore JSON ---
  const handleSelectRestoreFile = useCallback(
    async (file: File) => {
      try {
        const payload = await parseBackupFile(file);
        setConfirmDialog({ type: 'restore-json', payload });
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Gagal membaca file backup JSON.',
          'error'
        );
      }
    },
    [showToast]
  );

  const executeRestoreJson = useCallback(
    async (payload: BackupPayload) => {
      const now = Date.now();
      const restoredState: AppDataState = {
        template: payload.template,
        templateUpdatedAt: Math.max(payload.templateUpdatedAt, now),
        entries: payload.entries,
        entriesUpdatedAt: payload.entriesUpdatedAt,
        pendingSync: { template: false, dates: [] },
      };

      saveTemplateToStorage(restoredState.template, restoredState.templateUpdatedAt);
      saveEntriesToStorage(restoredState.entries, restoredState.entriesUpdatedAt);
      savePendingSyncToStorage(restoredState.pendingSync);
      setDataState(restoredState);
      dataRef.current = restoredState;
      setActiveCell(null);
      setExportModalOpen(false);

      const cfg = cloudConfigRef.current;
      if (!cfg) {
        showToast('Data berhasil dipulihkan dari backup JSON.', 'success');
        return;
      }

      if (!navigator.onLine) {
        const queuedPending = {
          template: true,
          dates: Object.keys(restoredState.entries),
        };
        savePendingSyncToStorage(queuedPending);
        setDataState((prev) => ({ ...prev, pendingSync: queuedPending }));
        setSyncStatus('offline');
        showToast('Data dipulihkan lokal. Akan disinkronkan saat online.', 'info');
        return;
      }

      setSyncStatus('saving');
      setIsSyncing(true);
      try {
        await cloudSaveAll(cfg, restoredState.template, restoredState.entries, now);
        setSyncStatus('synced');
        setLastCloudError(null);
        showToast('Data dipulihkan & langsung disinkronkan ke Cloud.', 'success');
      } catch (err) {
        const queuedPending = {
          template: true,
          dates: Object.keys(restoredState.entries),
        };
        savePendingSyncToStorage(queuedPending);
        setDataState((prev) => ({ ...prev, pendingSync: queuedPending }));
        setSyncStatus('offline');
        const message =
          err instanceof Error ? err.message : 'Gagal mengirim hasil restore ke Cloud.';
        setLastCloudError(message);
        showToast(`Data lokal dipulihkan, tetapi sinkron Cloud gagal: ${message}`, 'error');
      } finally {
        setIsSyncing(false);
      }
    },
    [showToast]
  );

  // --- Konfirmasi Modal ---
  const handleConfirmAction = useCallback(() => {
    if (!confirmDialog) return;

    if (confirmDialog.type === 'delete-col') {
      const colId = confirmDialog.id;
      updateTemplate((tpl) => ({
        ...tpl,
        columns: tpl.columns.filter((c) => c.id !== colId),
      }));
      setActiveCell((prev) => (prev?.colId === colId ? null : prev));
      setSelectedCellKeys((prev) => {
        const next = new Set<string>();
        for (const k of prev) {
          if (!k.endsWith(`__${colId}`)) next.add(k);
        }
        return next;
      });
      showToast('Kolom berhasil dihapus.', 'info');
    } else if (confirmDialog.type === 'delete-row') {
      const rowId = confirmDialog.id;
      updateTemplate((tpl) => ({
        ...tpl,
        rows: tpl.rows.filter((r) => r.id !== rowId),
      }));
      setActiveCell((prev) => (prev?.rowId === rowId ? null : prev));
      setSelectedCellKeys((prev) => {
        const next = new Set<string>();
        for (const k of prev) {
          if (!k.startsWith(`${rowId}__`)) next.add(k);
        }
        return next;
      });
      showToast('Baris berhasil dihapus.', 'info');
    } else if (confirmDialog.type === 'copy-yesterday') {
      executeCopyFromDate(confirmDialog.yesterdayDate);
    } else if (confirmDialog.type === 'restore-json') {
      void executeRestoreJson(confirmDialog.payload);
    } else if (confirmDialog.type === 'logout-unsynced') {
      void executeLogout();
    }

    setConfirmDialog(null);
  }, [confirmDialog, executeCopyFromDate, executeLogout, executeRestoreJson, showToast, updateTemplate]);

  const confirmModalContent = useMemo(() => {
    if (!confirmDialog) return null;
    if (confirmDialog.type === 'delete-col') {
      return {
        title: 'Hapus Kolom?',
        description: `Kolom "${confirmDialog.label}" akan dihapus permanen dari kerangka tabel untuk semua tanggal.`,
        confirmLabel: 'Hapus Kolom',
        danger: true,
      };
    }
    if (confirmDialog.type === 'delete-row') {
      return {
        title: 'Hapus Baris?',
        description: `Baris "${confirmDialog.label}" akan dihapus permanen dari kerangka tabel untuk semua tanggal.`,
        confirmLabel: 'Hapus Baris',
        danger: true,
      };
    }
    if (confirmDialog.type === 'copy-yesterday') {
      return {
        title: 'Timpa Catatan Hari Ini?',
        description: `Tanggal ${formatDisplayDateShort(activeDate)} sudah memiliki isi. Menyalin dari ${formatDisplayDateShort(confirmDialog.yesterdayDate)} akan mengganti seluruh isi pada tanggal ini.`,
        confirmLabel: 'Ya, Salin & Timpa',
        danger: false,
      };
    }
    if (confirmDialog.type === 'logout-unsynced') {
      return {
        title: 'Ada Perubahan Belum Tersinkron',
        description:
          'Perangkat sedang offline dan masih ada catatan yang belum terkirim ke Cloud. Jika Anda keluar akun sekarang, perubahan offline tersebut akan hilang. Tetap keluar?',
        confirmLabel: 'Tetap Keluar',
        danger: true,
      };
    }
    return {
      title: 'Pulihkan Backup JSON?',
      description:
        'Seluruh kerangka tabel dan catatan harian di perangkat ini akan diganti dengan isi file backup. Lanjutkan?',
      confirmLabel: 'Ya, Pulihkan',
      danger: true,
    };
  }, [activeDate, confirmDialog]);

  const activeEntry = dataState.entries[activeDate] ?? {};

  const activeEvaluatedMap = useMemo(
    () => evaluateTableFormulas(dataState.template, activeEntry),
    [dataState.template, activeEntry]
  );

  const selectedNumericStats = useMemo<SelectionNumericStats | null>(() => {
    if (!multiSelectMode || selectedCellKeys.size < 2) return null;
    let count = 0;
    let sum = 0;
    for (const key of selectedCellKeys) {
      const cell = activeEvaluatedMap.get(key);
      if (cell && !cell.isError && cell.numericValue !== null) {
        sum += cell.numericValue;
        count++;
      }
    }
    if (count < 2) return null;
    return { count, sum, avg: sum / count };
  }, [activeEvaluatedMap, multiSelectMode, selectedCellKeys]);

  const activeCellInfo = useMemo(() => {
    if (!activeCell) return null;
    const rowIndex = dataState.template.rows.findIndex((r) => r.id === activeCell.rowId);
    const colIndex = dataState.template.columns.findIndex((c) => c.id === activeCell.colId);
    if (rowIndex === -1 || colIndex === -1) return null;

    const cellKey = makeCellKey(activeCell.rowId, activeCell.colId);
    const evalCell = activeEvaluatedMap.get(cellKey);
    const colorId = activeEntry[makeCellColorKey(activeCell.rowId, activeCell.colId)] ?? '';

    return {
      rowId: activeCell.rowId,
      colId: activeCell.colId,
      cellRefLabel: formatCellRef(colIndex, rowIndex),
      rowLabel: dataState.template.rows[rowIndex].label || `Baris ${rowIndex + 1}`,
      colLabel: dataState.template.columns[colIndex].label || `Kolom ${colIndex + 1}`,
      rawValue: evalCell?.raw ?? '',
      displayValue: evalCell?.display ?? '',
      isFormula: Boolean(evalCell?.isFormula),
      isError: Boolean(evalCell?.isError),
      colorId,
    };
  }, [activeCell, activeEntry, activeEvaluatedMap, dataState.template]);

  // Wajib login pertama kali bila belum masuk akun Cloud & belum memilih mode offline
  if (!cloudConfig && !offlineMode) {
    return (
      <>
        <LoginScreen
          isBusy={isSyncing}
          errorMessage={lastCloudError}
          themeMode={themeMode}
          onCycleTheme={handleCycleTheme}
          onLogin={handleLoginFromScreen}
          onRegister={handleRegisterFromScreen}
          onUseOfflineMode={handleUseOfflineMode}
        />
        <Toast toast={toast} />
      </>
    );
  }

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-slate-50 dark:bg-slate-950">
      <TopBar
        activeDate={activeDate}
        isLocked={isLocked}
        cloudConnected={Boolean(cloudConfig)}
        username={cloudConfig?.username}
        syncStatus={syncStatus}
        searchQuery={searchQuery}
        canInstallPwa={Boolean(installPrompt)}
        canUndo={undoStack.length > 0}
        compactMobile={Boolean(activeCellInfo || multiSelectMode)}
        themeMode={themeMode}
        onPrevDate={() => handleChangeActiveDate(shiftDateStr(activeDate, -1))}
        onNextDate={() => handleChangeActiveDate(shiftDateStr(activeDate, 1))}
        onTodayDate={() => handleChangeActiveDate(getTodayDateStr())}
        onOpenCalendar={() => setCalendarOpen(true)}
        onToggleLock={() => setIsLocked((locked) => !locked)}
        onOpenCloudModal={() => setCloudModalOpen(true)}
        onOpenExportModal={() => setExportModalOpen(true)}
        onInstallPwa={() => void handleInstallPwa()}
        onUndo={handleUndo}
        onCycleTheme={handleCycleTheme}
        onSearchChange={setSearchQuery}
        onCopyYesterday={handleCopyYesterdayClick}
      />

      {multiSelectMode ? (
        <MultiSelectToolbar
          selectedCount={selectedCellKeys.size}
          hasClipboard={Boolean(copiedCells && copiedCells.items.length > 0)}
          numericStats={selectedNumericStats}
          onSelectAll={handleSelectAllVisibleCells}
          onCopy={handleCopySelectedCells}
          onPaste={handlePasteToSelected}
          onClear={handleClearSelectedCells}
          onColorAll={handleColorSelectedCells}
          onExit={handleExitMultiSelect}
        />
      ) : (
        activeCellInfo && (
          <CellToolbar
            cellRefLabel={activeCellInfo.cellRefLabel}
            rowLabel={activeCellInfo.rowLabel}
            colLabel={activeCellInfo.colLabel}
            rawValue={activeCellInfo.rawValue}
            displayValue={activeCellInfo.displayValue}
            isFormula={activeCellInfo.isFormula}
            isError={activeCellInfo.isError}
            colorId={activeCellInfo.colorId}
            hasClipboard={Boolean(copiedCells && copiedCells.items.length > 0)}
            cellInputMode={cellInputMode}
            onToggleInputMode={handleToggleInputMode}
            onChangeValue={(val) =>
              handleCellChange(activeCellInfo.rowId, activeCellInfo.colId, val)
            }
            onInsertOperator={(op) => {
              const current = activeCellInfo.rawValue;
              // Jika user mengetuk + - * / pada angka biasa tanpa =, otomatis awali dengan = agar langsung dihitung!
              if (
                current.trim() !== '' &&
                !current.trimStart().startsWith('=') &&
                ['+', '-', '*', '/'].includes(op) &&
                /^-?[\d.,\s]+$/.test(current.trim())
              ) {
                handleCellChange(activeCellInfo.rowId, activeCellInfo.colId, `=${current.trim()}${op}`);
                return;
              }
              handleCellChange(activeCellInfo.rowId, activeCellInfo.colId, `${current}${op}`);
            }}
            onInsertSnippet={(snippet) => {
              const current = activeCellInfo.rawValue;
              const nextVal =
                current.trim() === '' ? snippet : `${current}${snippet.replace(/^=/, '')}`;
              handleCellChange(activeCellInfo.rowId, activeCellInfo.colId, nextVal);
            }}
            onSelectColor={(colorId) =>
              handleCellColorChange(activeCellInfo.rowId, activeCellInfo.colId, colorId)
            }
            onStepCell={handleStepCell}
            onEnterMultiSelect={() =>
              handleStartMultiSelect({
                rowId: activeCellInfo.rowId,
                colId: activeCellInfo.colId,
              })
            }
            onPasteHere={() =>
              pasteBlockAtCoord({
                rowId: activeCellInfo.rowId,
                colId: activeCellInfo.colId,
              })
            }
            onClose={() => setActiveCell(null)}
          />
        )
      )}

      <main className="flex min-h-0 flex-1 flex-col">
        <NoteTable
          template={dataState.template}
          entry={activeEntry}
          isLocked={isLocked}
          searchQuery={searchQuery}
          activeCell={activeCell}
          multiSelectMode={multiSelectMode}
          selectedCellKeys={selectedCellKeys}
          cellInputMode={cellInputMode}
          editorFocusSeq={editorFocusSeq}
          onSelectCell={setActiveCell}
          onStartMultiSelect={handleStartMultiSelect}
          onToggleSelectCell={handleToggleSelectCell}
          onSelectRangeTo={handleSelectRangeTo}
          onStepCell={handleStepCell}
          onCellChange={handleCellChange}
          onColumnLabelChange={handleColumnLabelChange}
          onRowLabelChange={handleRowLabelChange}
          onAddColumn={handleAddColumn}
          onAddRow={handleAddRow}
          onMoveColumn={handleMoveColumn}
          onMoveRow={handleMoveRow}
          onRequestDeleteColumn={(id, label) =>
            setConfirmDialog({ type: 'delete-col', id, label })
          }
          onRequestDeleteRow={(id, label) =>
            setConfirmDialog({ type: 'delete-row', id, label })
          }
        />
      </main>

      <DatePickerModal
        open={calendarOpen}
        activeDate={activeDate}
        filledDates={filledDatesSet}
        onSelectDate={handleChangeActiveDate}
        onClose={() => setCalendarOpen(false)}
      />

      <CloudModal
        open={cloudModalOpen}
        config={cloudConfig}
        syncStatus={syncStatus}
        lastError={lastCloudError}
        isSyncing={isSyncing}
        themeMode={themeMode}
        onSelectTheme={handleSelectTheme}
        onSyncNow={async () => {
          if (!cloudConfigRef.current) return;
          const ok = await syncFullWithCloud(cloudConfigRef.current);
          if (ok) showToast('Data berhasil disinkronkan.', 'success');
        }}
        onLoginFromModal={handleLoginFromModal}
        onChangePin={handleChangeCloudPin}
        onLogout={handleLogout}
        onClose={() => setCloudModalOpen(false)}
      />

      <ExportModal
        open={exportModalOpen}
        activeDate={activeDate}
        dataState={dataState}
        onNotify={showToast}
        onSelectRestoreFile={handleSelectRestoreFile}
        onClose={() => setExportModalOpen(false)}
      />

      <ConfirmModal
        open={Boolean(confirmDialog && confirmModalContent)}
        title={confirmModalContent?.title ?? ''}
        description={confirmModalContent?.description ?? ''}
        confirmLabel={confirmModalContent?.confirmLabel}
        danger={confirmModalContent?.danger}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmDialog(null)}
      />

      <Toast toast={toast} />
    </div>
  );
}
