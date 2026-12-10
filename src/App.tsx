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
import { parseBackupFile } from './utils/exportUtils';
import { LoginScreen } from './components/LoginScreen';
import { TopBar } from './components/TopBar';
import { CellToolbar } from './components/CellToolbar';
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
  | null;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const SYNC_DEBOUNCE_MS = 1500;
const AUTO_POLL_INTERVAL_MS = 30000;
const FOCUS_SYNC_COOLDOWN_MS = 5000;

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
  const [dataState, setDataState] = useState<AppDataState>(() => loadInitialAppData());
  const [activeDate, setActiveDate] = useState<string>(() => getTodayDateStr());
  const [isLocked, setIsLocked] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeCell, setActiveCell] = useState<ActiveCellCoord | null>(null);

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

  const showToast = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const filledDatesSet = useMemo(
    () => new Set(getFilledDates(dataState.entries)),
    [dataState.entries]
  );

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
  }, []);

  // Kirim semua perubahan di antrean pendingSync ke Cloud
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

      try {
        if (dataRef.current.pendingSync.template) {
          const snapshotTemplate = dataRef.current.template;
          const snapshotTs = dataRef.current.templateUpdatedAt || Date.now();
          await cloudSaveTemplate(cfg, snapshotTemplate, snapshotTs, options);

          setDataState((prev) => {
            const stillSame = prev.templateUpdatedAt === snapshotTs;
            const nextPending = {
              ...prev.pendingSync,
              template: stillSame ? false : prev.pendingSync.template,
            };
            savePendingSyncToStorage(nextPending);
            return { ...prev, pendingSync: nextPending };
          });
        }

        const datesToPush = [...dataRef.current.pendingSync.dates];
        for (const date of datesToPush) {
          const snapshotEntry = dataRef.current.entries[date] ?? {};
          const snapshotTs = dataRef.current.entriesUpdatedAt[date] || Date.now();
          await cloudSaveEntry(cfg, date, snapshotEntry, snapshotTs, options);

          setDataState((prev) => {
            const stillSame = (prev.entriesUpdatedAt[date] || 0) === snapshotTs;
            const nextDates = stillSame
              ? prev.pendingSync.dates.filter((d) => d !== date)
              : prev.pendingSync.dates;
            const nextPending = {
              ...prev.pendingSync,
              dates: nextDates,
            };
            savePendingSyncToStorage(nextPending);
            return { ...prev, pendingSync: nextPending };
          });
        }

        setLastCloudError(null);
        const remaining = dataRef.current.pendingSync;
        if (remaining.template || remaining.dates.length > 0) {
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
            await cloudSaveTemplate(
              cfg,
              mergedState.template,
              mergedState.templateUpdatedAt || Date.now()
            );
          }
          for (const date of mergeResult.pushDates) {
            await cloudSaveEntry(
              cfg,
              date,
              mergedState.entries[date] ?? {},
              mergedState.entriesUpdatedAt[date] || Date.now()
            );
          }

          const cleanPending = { template: false, dates: [] };
          savePendingSyncToStorage(cleanPending);
          setDataState((prev) => ({ ...prev, pendingSync: cleanPending }));
        }

        setSyncStatus('synced');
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

  const handleLogout = useCallback(async () => {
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

  // --- Handler Perubahan Data Laci 2 (Catatan Harian & Warna Sel) ---
  const updateDateEntryKey = useCallback(
    (entryKey: string, value: string | null) => {
      const now = Date.now();
      const targetDate = activeDate;

      setDataState((prev) => {
        const prevDateEntry = prev.entries[targetDate] ?? {};
        const nextDateEntry = { ...prevDateEntry };
        if (value === null || value === '') {
          if (entryKey.startsWith('__bg__')) {
            delete nextDateEntry[entryKey];
          } else {
            nextDateEntry[entryKey] = '';
          }
        } else {
          nextDateEntry[entryKey] = value;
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
    },
    [activeDate, scheduleDebouncedSync]
  );

  const handleCellChange = useCallback(
    (rowId: string, colId: string, value: string) => {
      updateDateEntryKey(makeCellKey(rowId, colId), value);
    },
    [updateDateEntryKey]
  );

  const handleCellColorChange = useCallback(
    (rowId: string, colId: string, colorId: string) => {
      updateDateEntryKey(makeCellColorKey(rowId, colId), colorId || null);
    },
    [updateDateEntryKey]
  );

  // --- Salin Kemarin ---
  const executeCopyFromDate = useCallback(
    (sourceDate: string) => {
      const sourceEntry = dataRef.current.entries[sourceDate];
      if (!sourceEntry) return;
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
      showToast(`Catatan dari ${formatDisplayDateShort(sourceDate)} berhasil disalin.`, 'success');
    },
    [activeDate, scheduleDebouncedSync, showToast]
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
      showToast('Kolom berhasil dihapus.', 'info');
    } else if (confirmDialog.type === 'delete-row') {
      const rowId = confirmDialog.id;
      updateTemplate((tpl) => ({
        ...tpl,
        rows: tpl.rows.filter((r) => r.id !== rowId),
      }));
      setActiveCell((prev) => (prev?.rowId === rowId ? null : prev));
      showToast('Baris berhasil dihapus.', 'info');
    } else if (confirmDialog.type === 'copy-yesterday') {
      executeCopyFromDate(confirmDialog.yesterdayDate);
    } else if (confirmDialog.type === 'restore-json') {
      void executeRestoreJson(confirmDialog.payload);
    }

    setConfirmDialog(null);
  }, [confirmDialog, executeCopyFromDate, executeRestoreJson, showToast, updateTemplate]);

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
    return {
      title: 'Pulihkan Backup JSON?',
      description:
        'Seluruh kerangka tabel dan catatan harian di perangkat ini akan diganti dengan isi file backup. Lanjutkan?',
      confirmLabel: 'Ya, Pulihkan',
      danger: true,
    };
  }, [activeDate, confirmDialog]);

  const activeEntry = dataState.entries[activeDate] ?? {};

  const activeCellInfo = useMemo(() => {
    if (!activeCell) return null;
    const rowIndex = dataState.template.rows.findIndex((r) => r.id === activeCell.rowId);
    const colIndex = dataState.template.columns.findIndex((c) => c.id === activeCell.colId);
    if (rowIndex === -1 || colIndex === -1) return null;

    const evaluated = evaluateTableFormulas(dataState.template, activeEntry);
    const cellKey = makeCellKey(activeCell.rowId, activeCell.colId);
    const evalCell = evaluated.get(cellKey);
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
  }, [activeCell, activeEntry, dataState.template]);

  // Wajib login pertama kali bila belum masuk akun Cloud & belum memilih mode offline
  if (!cloudConfig && !offlineMode) {
    return (
      <>
        <LoginScreen
          isBusy={isSyncing}
          errorMessage={lastCloudError}
          onLogin={handleLoginFromScreen}
          onRegister={handleRegisterFromScreen}
          onUseOfflineMode={handleUseOfflineMode}
        />
        <Toast toast={toast} />
      </>
    );
  }

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-slate-50">
      <TopBar
        activeDate={activeDate}
        isLocked={isLocked}
        cloudConnected={Boolean(cloudConfig)}
        username={cloudConfig?.username}
        syncStatus={syncStatus}
        searchQuery={searchQuery}
        canInstallPwa={Boolean(installPrompt)}
        onPrevDate={() => handleChangeActiveDate(shiftDateStr(activeDate, -1))}
        onNextDate={() => handleChangeActiveDate(shiftDateStr(activeDate, 1))}
        onTodayDate={() => handleChangeActiveDate(getTodayDateStr())}
        onOpenCalendar={() => setCalendarOpen(true)}
        onToggleLock={() => setIsLocked((locked) => !locked)}
        onOpenCloudModal={() => setCloudModalOpen(true)}
        onOpenExportModal={() => setExportModalOpen(true)}
        onInstallPwa={() => void handleInstallPwa()}
        onSearchChange={setSearchQuery}
        onCopyYesterday={handleCopyYesterdayClick}
      />

      {activeCellInfo && (
        <CellToolbar
          cellRefLabel={activeCellInfo.cellRefLabel}
          rowLabel={activeCellInfo.rowLabel}
          colLabel={activeCellInfo.colLabel}
          rawValue={activeCellInfo.rawValue}
          displayValue={activeCellInfo.displayValue}
          isFormula={activeCellInfo.isFormula}
          isError={activeCellInfo.isError}
          colorId={activeCellInfo.colorId}
          onChangeValue={(val) =>
            handleCellChange(activeCellInfo.rowId, activeCellInfo.colId, val)
          }
          onInsertSnippet={(snippet) => {
            const current = activeCellInfo.rawValue;
            const nextVal =
              current.trim() === '' ? snippet : `${current}${snippet.replace(/^=/, '')}`;
            handleCellChange(activeCellInfo.rowId, activeCellInfo.colId, nextVal);
          }}
          onSelectColor={(colorId) =>
            handleCellColorChange(activeCellInfo.rowId, activeCellInfo.colId, colorId)
          }
          onClose={() => setActiveCell(null)}
        />
      )}

      <main className="flex min-h-0 flex-1 flex-col">
        <NoteTable
          template={dataState.template}
          entry={activeEntry}
          isLocked={isLocked}
          searchQuery={searchQuery}
          activeCell={activeCell}
          onSelectCell={setActiveCell}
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
