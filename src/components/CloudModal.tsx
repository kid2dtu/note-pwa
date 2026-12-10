import { useEffect, useState } from 'react';
import {
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  Sun,
  User,
  X,
} from 'lucide-react';
import type { CloudConfig, SyncStatus } from '../types';
import { getDefaultGasUrl } from '../utils/storage';
import { normalizeUsername, validateUsername } from '../utils/cloudSync';
import type { ThemeMode } from '../utils/theme';

interface CloudModalProps {
  open: boolean;
  config: CloudConfig | null;
  syncStatus: SyncStatus;
  lastError: string | null;
  isSyncing: boolean;
  themeMode: ThemeMode;
  onSelectTheme: (mode: ThemeMode) => void;
  onSyncNow: () => Promise<void>;
  onLoginFromModal: (config: CloudConfig, mode: 'login' | 'register') => Promise<void>;
  onChangePin: (oldPin: string, newPin: string) => Promise<boolean>;
  onLogout: () => Promise<void>;
  onClose: () => void;
}

const THEME_OPTIONS: Array<{ mode: ThemeMode; label: string; Icon: typeof Sun }> = [
  { mode: 'light', label: 'Terang', Icon: Sun },
  { mode: 'dark', label: 'Gelap', Icon: Moon },
  { mode: 'system', label: 'Otomatis', Icon: Monitor },
];

export function CloudModal({
  open,
  config,
  syncStatus,
  lastError,
  isSyncing,
  themeMode,
  onSelectTheme,
  onSyncNow,
  onLoginFromModal,
  onChangePin,
  onLogout,
  onClose,
}: CloudModalProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [showChangePin, setShowChangePin] = useState(false);
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [pinFormError, setPinFormError] = useState<string | null>(null);
  const [changingPin, setChangingPin] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (open) {
      setAuthMode('login');
      setUsername(config?.username || '');
      setPin(config?.pin || '');
      setShowPin(false);
      setFormError(null);
      setShowChangePin(false);
      setOldPin('');
      setNewPin('');
      setConfirmNewPin('');
      setPinFormError(null);
      setLoggingOut(false);
    }
  }, [open, config]);

  if (!open) return null;

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const userErr = validateUsername(username);
    if (userErr) {
      setFormError(userErr);
      return;
    }
    const trimmedPin = pin.trim();
    if (trimmedPin.length < 4) {
      setFormError('PIN Rahasia minimal 4 karakter.');
      return;
    }

    await onLoginFromModal(
      {
        url: getDefaultGasUrl(),
        username: normalizeUsername(username),
        pin: trimmedPin,
      },
      authMode
    );
  };

  const handleChangePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinFormError(null);

    const cleanOld = oldPin.trim();
    const cleanNew = newPin.trim();
    const cleanConfirm = confirmNewPin.trim();

    if (cleanOld.length < 4) {
      setPinFormError('Masukkan PIN lama Anda (minimal 4 karakter).');
      return;
    }
    if (cleanNew.length < 4) {
      setPinFormError('PIN baru minimal 4 karakter.');
      return;
    }
    if (cleanNew !== cleanConfirm) {
      setPinFormError('Konfirmasi PIN baru tidak sama.');
      return;
    }
    if (cleanOld === cleanNew) {
      setPinFormError('PIN baru harus berbeda dari PIN lama.');
      return;
    }

    setChangingPin(true);
    try {
      const ok = await onChangePin(cleanOld, cleanNew);
      if (ok) {
        setPin(cleanNew);
        setShowChangePin(false);
        setOldPin('');
        setNewPin('');
        setConfirmNewPin('');
      }
    } finally {
      setChangingPin(false);
    }
  };

  const handleLogoutClick = async () => {
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
    }
  };

  const statusText =
    syncStatus === 'synced'
      ? 'Tersinkron Otomatis'
      : syncStatus === 'saving'
        ? 'Menyimpan...'
        : 'Offline / Menunggu Sinyal';

  const errorToShow = formError || lastError;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 p-3 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-modal-title"
      onClick={onClose}
    >
      <div
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl dark:border dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-400">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="cloud-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Akun &amp; Pengaturan
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {config ? `Status: ${statusText}` : 'Mode Offline Lokal (Belum Masuk Akun)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Tutup pengaturan Cloud"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Pilihan Tampilan Tema (Terang / Gelap / Otomatis) */}
        <div className="mt-4">
          <span className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Tampilan Tema
          </span>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {THEME_OPTIONS.map(({ mode, label, Icon }) => {
              const active = themeMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onSelectTheme(mode)}
                  className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-white text-teal-800 shadow-xs dark:bg-slate-700 dark:text-teal-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Jika SUDAH login ke Cloud */}
        {config ? (
          <div className="mt-4 space-y-3.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="flex items-center gap-3 rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5 dark:border-teal-900 dark:bg-teal-950/40">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white dark:bg-teal-600">
                <User className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-teal-700 dark:text-teal-400">Masuk sebagai</p>
                <p className="truncate text-base font-bold text-slate-900 dark:text-slate-100">
                  @{config.username}
                </p>
              </div>
            </div>

            {errorToShow && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
                {errorToShow}
              </div>
            )}

            <button
              type="button"
              disabled={isSyncing || changingPin || loggingOut}
              onClick={() => void onSyncNow()}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 active:bg-teal-900 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-700"
            >
              <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isSyncing || changingPin || loggingOut}
                onClick={() => {
                  setShowChangePin((v) => !v);
                  setPinFormError(null);
                }}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 active:bg-slate-200 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <KeyRound className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <span>{showChangePin ? 'Tutup Ubah PIN' : 'Ubah PIN'}</span>
              </button>

              <button
                type="button"
                disabled={isSyncing || changingPin || loggingOut}
                onClick={() => void handleLogoutClick()}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100 active:bg-red-200 disabled:opacity-60 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
              >
                <LogOut className="h-4 w-4" />
                <span>{loggingOut ? 'Keluar...' : 'Keluar Akun'}</span>
              </button>
            </div>

            {showChangePin && (
              <form
                onSubmit={handleChangePinSubmit}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-800/70"
              >
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Ubah PIN Akun @{config.username}
                </h3>
                <input
                  type="password"
                  value={oldPin}
                  onChange={(e) => setOldPin(e.target.value)}
                  placeholder="PIN lama..."
                  autoComplete="current-password"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                />
                <input
                  type="password"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="PIN baru (min. 4 karakter)..."
                  autoComplete="new-password"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                />
                <input
                  type="password"
                  value={confirmNewPin}
                  onChange={(e) => setConfirmNewPin(e.target.value)}
                  placeholder="Ulangi PIN baru..."
                  autoComplete="new-password"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                />

                {pinFormError && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {pinFormError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={changingPin}
                  className="flex h-10 w-full items-center justify-center rounded-lg bg-slate-800 px-3 text-xs font-semibold text-white hover:bg-slate-900 active:bg-black disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-700"
                >
                  {changingPin ? 'Menyimpan PIN Baru...' : 'Simpan PIN Baru'}
                </button>
              </form>
            )}

            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Sinkronisasi berjalan otomatis di latar belakang setiap ada perubahan, saat Anda
              kembali ke aplikasi, dan saat sinyal pulih. Data akun Anda terpisah penuh dari
              pengguna lain.
            </p>
          </div>
        ) : (
          /* Jika sedang dalam Mode Offline Lokal, sediakan form Masuk/Daftar Cloud */
          <form
            onSubmit={handleConnectSubmit}
            className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800"
          >
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className={`min-h-9 rounded-lg text-xs font-semibold ${
                  authMode === 'login'
                    ? 'bg-white text-teal-800 shadow-xs dark:bg-slate-700 dark:text-teal-300'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Masuk Akun
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('register')}
                className={`min-h-9 rounded-lg text-xs font-semibold ${
                  authMode === 'register'
                    ? 'bg-white text-teal-800 shadow-xs dark:bg-slate-700 dark:text-teal-300'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Daftar Baru
              </button>
            </div>

            <div>
              <label
                htmlFor="modal-username"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Nama Pengguna
              </label>
              <input
                id="modal-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="contoh: budi"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="modal-pin"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                PIN Rahasia (min. 4 karakter)
              </label>
              <div className="relative">
                <input
                  id="modal-pin"
                  type={showPin ? 'text' : 'password'}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Masukkan PIN..."
                  className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 pl-3 pr-11 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((s) => !s)}
                  className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700"
                  aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                >
                  {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {errorToShow && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
                {errorToShow}
              </div>
            )}

            <button
              type="submit"
              disabled={isSyncing}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 active:bg-teal-900 disabled:opacity-60 dark:bg-teal-600"
            >
              <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>
                {isSyncing
                  ? 'Menghubungkan...'
                  : authMode === 'register'
                    ? 'Daftar & Sinkronkan'
                    : 'Masuk & Sinkronkan'}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
