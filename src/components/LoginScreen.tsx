import { useState } from 'react';
import {
  Eye,
  EyeOff,
  LogIn,
  Monitor,
  Moon,
  Sun,
  Table2,
  UserPlus,
  WifiOff,
} from 'lucide-react';
import type { CloudConfig } from '../types';
import { getDefaultGasUrl } from '../utils/storage';
import { normalizeUsername, validateUsername } from '../utils/cloudSync';
import { getThemeLabel, type ThemeMode } from '../utils/theme';

interface LoginScreenProps {
  isBusy: boolean;
  errorMessage: string | null;
  themeMode: ThemeMode;
  onCycleTheme: () => void;
  onLogin: (config: CloudConfig) => Promise<void>;
  onRegister: (config: CloudConfig) => Promise<void>;
  onUseOfflineMode: () => void;
}

export function LoginScreen({
  isBusy,
  errorMessage,
  themeMode,
  onCycleTheme,
  onLogin,
  onRegister,
  onUseOfflineMode,
}: LoginScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const userErr = validateUsername(username);
    if (userErr) {
      setFormError(userErr);
      return;
    }

    const cleanPin = pin.trim();
    if (cleanPin.length < 4) {
      setFormError('PIN Rahasia minimal 4 karakter.');
      return;
    }

    if (mode === 'register' && cleanPin !== confirmPin.trim()) {
      setFormError('Konfirmasi PIN tidak sama.');
      return;
    }

    const config: CloudConfig = {
      url: getDefaultGasUrl(),
      username: normalizeUsername(username),
      pin: cleanPin,
    };

    if (mode === 'register') {
      await onRegister(config);
    } else {
      await onLogin(config);
    }
  };

  const displayError = formError || errorMessage;
  const ThemeIcon = themeMode === 'light' ? Sun : themeMode === 'dark' ? Moon : Monitor;

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center bg-gradient-to-b from-teal-50 via-slate-50 to-slate-100 px-4 py-6 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
      {/* Tombol ganti tema di pojok kanan atas */}
      <button
        type="button"
        onClick={onCycleTheme}
        className="absolute right-4 top-4 flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white/90 px-3 text-xs font-semibold text-slate-700 shadow-2xs active:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-200"
        title={`Tema: ${getThemeLabel(themeMode)}`}
      >
        <ThemeIcon className="h-4 w-4 text-teal-700 dark:text-teal-400" />
        <span>{getThemeLabel(themeMode)}</span>
      </button>

      <div className="w-full max-w-sm rounded-3xl border border-slate-200/80 bg-white p-6 shadow-lg dark:border-slate-800 dark:bg-slate-900">
        {/* Header / Brand */}
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-700 text-white shadow-md dark:bg-teal-600">
            <Table2 className="h-7 w-7" />
          </div>
          <h1 className="mt-3 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Catatan Tabel Harian
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Masuk dengan akun Anda agar catatan tersimpan aman &amp; otomatis sinkron di HP dan
            laptop.
          </p>
        </div>

        {/* Tab Masuk / Daftar Baru */}
        <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setFormError(null);
            }}
            className={`min-h-10 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'login'
                ? 'bg-white text-teal-800 shadow-xs dark:bg-slate-700 dark:text-teal-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Masuk
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setFormError(null);
            }}
            className={`min-h-10 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'register'
                ? 'bg-white text-teal-800 shadow-xs dark:bg-slate-700 dark:text-teal-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Daftar Akun Baru
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label
              htmlFor="login-username"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Nama Pengguna
            </label>
            <input
              id="login-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="contoh: budi atau ani_01"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="username"
              spellCheck={false}
              className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-500"
            />
          </div>

          <div>
            <label
              htmlFor="login-pin"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              PIN Rahasia (min. 4 karakter)
            </label>
            <div className="relative">
              <input
                id="login-pin"
                type={showPin ? 'text' : 'password'}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Masukkan PIN..."
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 pl-3 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-500"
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

          {mode === 'register' && (
            <div>
              <label
                htmlFor="login-confirm-pin"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Ulangi PIN Rahasia
              </label>
              <input
                id="login-confirm-pin"
                type={showPin ? 'text' : 'password'}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                placeholder="Ketik ulang PIN..."
                autoComplete="new-password"
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-500"
              />
            </div>
          )}

          {displayError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
              {displayError}
            </div>
          )}

          <button
            type="submit"
            disabled={isBusy}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white shadow-xs hover:bg-teal-800 active:bg-teal-900 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-700"
          >
            {mode === 'register' ? (
              <>
                <UserPlus className="h-4 w-4" />
                <span>{isBusy ? 'Mendaftarkan Akun...' : 'Daftar & Mulai Mencatat'}</span>
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4" />
                <span>{isBusy ? 'Memeriksa Akun...' : 'Masuk & Sinkronkan'}</span>
              </>
            )}
          </button>
        </form>

        <div className="mt-4 border-t border-slate-100 pt-3.5 text-center dark:border-slate-800">
          <button
            type="button"
            disabled={isBusy}
            onClick={onUseOfflineMode}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <WifiOff className="h-3.5 w-3.5" />
            <span>Gunakan Mode Offline Saja (Tanpa Akun)</span>
          </button>
        </div>
      </div>

      <p className="mt-4 max-w-xs text-center text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
        Setelah masuk 1 kali, sesi Anda tersimpan di perangkat sehingga aplikasi tetap berjalan
        penuh walau saat mode pesawat.
      </p>
    </div>
  );
}
