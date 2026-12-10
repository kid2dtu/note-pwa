import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppDataState,
  BackupPayload,
  CloudConfig,
  SyncStatus,
} from './types';
import { formatDisplayDateShort, getTodayDateStr, shiftDateStr } from './utils/date';
import {
  clearCloudConfig,
  generateId,
  getFilledDates,
  hasEntryContent,
  loadCloudConfig,
  loadInitialAppData,
  makeCellKey,
  saveCloudConfig,
  saveEntriesToStorage,
  savePendingSyncToStorage,
  saveTemplateToStorage,
} from './utils/storage';
import {
  cloudChangePin,
  cloudLoad,
  cloudSaveAll,
  cloudSaveEntry,
  cloudSaveTemplate,
  mergeCloudAndLocal,
} from './utils/cloudSync';
import { parseBackupFile } from './utils/exportUtils';
import { TopBar } from './components/TopBar';
import { NoteTable } from './components/NoteTable';
import { DatePickerModal } from './components/DatePickerModal';
import { CloudModal } from './components/CloudModal';
import { ExportModal } from './components/ExportModal';
import { ConfirmModal } from './components/ConfirmModal';
import { Toast, type ToastMessage } from './components/Toast';

type ConfirmDialogState =
  | { type: 'delete-col'; id: string; label: string }
  | { type: 'delete-row'; id: string; label: string }
  | { type: 'copy-yesterday'; yesterdayDate: string }
  | { type: 'restore-json'; payload: BackupPayload }
  | null;

const SYNC_DEBOUNCE_MS = 1500;

export default function App() {
  const [dataState, setDataState] = useState<AppDataState>(() => loadInitialAppData());
  const [activeDate, setActiveDate] = useState<string>(() => getTodayDateStr());
  const [isLocked, setIsLocked] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [cloudConfig, setCloudConfig] = useState<CloudConfig | null>(() => loadCloudConfig());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    typeof navigator !== 'undefined' && navigator.onLine ? 'synced' : 'offline'
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastCloudError, setLastCloudError] = useState<string | null>(null);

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

  // Kirim semua perubahan di antrean pendingSync ke Cloud
  const flushPendingSync = useCallback(
    async (configOverride?: CloudConfig) => {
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
        // Kirim template bila ada perubahan tertunda
        if (dataRef.current.pendingSync.template) {
          const snapshotTemplate = dataRef.current.template;
          const snapshotTs = dataRef.current.templateUpdatedAt || Date.now();
          await cloudSaveTemplate(cfg, snapshotTemplate, snapshotTs);

          setDataState((prev) => {
            // Hanya tandai selesai jika tidak ada edit baru selama pengiriman
            const stillSame = prev.templateUpdatedAt === snapshotTs;
            const nextPending = {
              ...prev.pendingSync,
              template: stillSame ? false : prev.pendingSync.template,
            };
            savePendingSyncToStorage(nextPending);
            return { ...prev, pendingSync: nextPending };
          });
        }

        // Kirim tiap tanggal yang tertunda satu per satu
        const datesToPush = [...dataRef.current.pendingSync.dates];
        for (const date of datesToPush) {
          const snapshotEntry = dataRef.current.entries[date] ?? {};
          const snapshotTs = dataRef.current.entriesUpdatedAt[date] || Date.now();
          await cloudSaveEntry(cfg, date, snapshotEntry, snapshotTs);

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
        if (/pin|url|deploy|server cloud/i.test(message)) {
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
      options?: { silent?: boolean }
    ): Promise<{ ok: boolean; pinInitialized: boolean }> => {
      if (!navigator.onLine) {
        const msg = 'Perangkat sedang offline. Sambungkan internet untuk sinkronisasi Cloud.';
        setSyncStatus('offline');
        setLastCloudError(msg);
        if (!options?.silent) showToast(msg, 'error');
        return { ok: false, pinInitialized: false };
      }

      setIsSyncing(true);
      setSyncStatus('saving');
      setLastCloudError(null);

      try {
        const cloudResp = await cloudLoad(cfg);
        const mergeResult = mergeCloudAndLocal(dataRef.current, cloudResp);

        if (mergeResult.cloudIsEmpty) {
          const now = Date.now();
          const finalState: AppDataState = {
            ...mergeResult.merged,
            templateUpdatedAt: mergeResult.merged.templateUpdatedAt || now,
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

          // Dorong bagian lokal yang lebih baru dari Cloud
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
        return { ok: true, pinInitialized: Boolean(cloudResp.pinInitialized) };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Sinkronisasi Cloud gagal.';
        setLastCloudError(message);
        setSyncStatus('offline');
        if (!options?.silent) {
          showToast(message, 'error');
        } else if (/pin|url|deploy|server cloud/i.test(message)) {
          showToast(message, 'error');
        }
        return { ok: false, pinInitialized: false };
      } finally {
        setIsSyncing(false);
      }
    },
    [showToast]
  );

  // Sinkron otomatis saat aplikasi dibuka jika Cloud aktif & online
  useEffect(() => {
    const initialCfg = cloudConfigRef.current;
    if (!initialCfg) return;

    if (navigator.onLine) {
      void syncFullWithCloud(initialCfg, { silent: true });
    } else {
      setSyncStatus('offline');
    }
  }, [syncFullWithCloud]);

  // Pantau status jaringan online/offline
  useEffect(() => {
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

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushPendingSync, syncFullWithCloud]);

  // Bersihkan timer saat unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) window.clearTimeout(debounceTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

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

  // --- Handler Perubahan Data Laci 2 (Catatan Harian) ---
  const handleCellChange = useCallback(
    (rowId: string, colId: string, value: string) => {
      const now = Date.now();
      const cellKey = makeCellKey(rowId, colId);
      const targetDate = activeDate;

      setDataState((prev) => {
        const prevDateEntry = prev.entries[targetDate] ?? {};
        const nextDateEntry = { ...prevDateEntry, [cellKey]: value };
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

  // --- Pengaturan Cloud ---
  const handleSaveAndSyncCloud = useCallback(
    async (newConfig: CloudConfig) => {
      const result = await syncFullWithCloud(newConfig);
      if (result.ok) {
        saveCloudConfig(newConfig);
        setCloudConfig(newConfig);
        cloudConfigRef.current = newConfig;
        setCloudModalOpen(false);
        showToast(
          result.pinInitialized
            ? 'PIN baru berhasil diatur di Cloud & data tersinkron.'
            : 'Cloud berhasil terhubung & tersinkron.',
          'success'
        );
      }
    },
    [showToast, syncFullWithCloud]
  );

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
        await cloudChangePin({ url: cfg.url, pin: oldPin }, newPin);
        const updatedConfig: CloudConfig = { url: cfg.url, pin: newPin };
        saveCloudConfig(updatedConfig);
        setCloudConfig(updatedConfig);
        cloudConfigRef.current = updatedConfig;
        showToast('PIN Cloud berhasil diubah.', 'success');
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal mengubah PIN Cloud.';
        setLastCloudError(message);
        showToast(message, 'error');
        return false;
      }
    },
    [showToast]
  );

  const handleDisconnectCloud = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    clearCloudConfig();
    setCloudConfig(null);
    cloudConfigRef.current = null;
    setLastCloudError(null);

    const emptyPending = { template: false, dates: [] };
    savePendingSyncToStorage(emptyPending);
    setDataState((prev) => ({ ...prev, pendingSync: emptyPending }));

    setCloudModalOpen(false);
    showToast('Cloud diputus. Aplikasi berjalan dalam mode offline.', 'info');
  }, [showToast]);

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
      showToast('Kolom berhasil dihapus.', 'info');
    } else if (confirmDialog.type === 'delete-row') {
      const rowId = confirmDialog.id;
      updateTemplate((tpl) => ({
        ...tpl,
        rows: tpl.rows.filter((r) => r.id !== rowId),
      }));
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

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-slate-50">
      <TopBar
        activeDate={activeDate}
        isLocked={isLocked}
        cloudConnected={Boolean(cloudConfig)}
        syncStatus={syncStatus}
        searchQuery={searchQuery}
        onPrevDate={() => setActiveDate((d) => shiftDateStr(d, -1))}
        onNextDate={() => setActiveDate((d) => shiftDateStr(d, 1))}
        onTodayDate={() => setActiveDate(getTodayDateStr())}
        onOpenCalendar={() => setCalendarOpen(true)}
        onToggleLock={() => setIsLocked((locked) => !locked)}
        onOpenCloudModal={() => setCloudModalOpen(true)}
        onOpenExportModal={() => setExportModalOpen(true)}
        onSearchChange={setSearchQuery}
        onCopyYesterday={handleCopyYesterdayClick}
      />

      <main className="flex min-h-0 flex-1 flex-col">
        <NoteTable
          template={dataState.template}
          entry={activeEntry}
          isLocked={isLocked}
          searchQuery={searchQuery}
          onCellChange={handleCellChange}
          onColumnLabelChange={handleColumnLabelChange}
          onRowLabelChange={handleRowLabelChange}
          onAddColumn={handleAddColumn}
          onAddRow={handleAddRow}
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
        onSelectDate={setActiveDate}
        onClose={() => setCalendarOpen(false)}
      />

      <CloudModal
        open={cloudModalOpen}
        config={cloudConfig}
        syncStatus={syncStatus}
        lastError={lastCloudError}
        isSyncing={isSyncing}
        onSaveAndSync={handleSaveAndSyncCloud}
        onChangePin={handleChangeCloudPin}
        onDisconnect={handleDisconnectCloud}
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
