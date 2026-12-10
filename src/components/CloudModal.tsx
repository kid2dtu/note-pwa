import { useEffect, useState } from 'react';
import { Cloud, CloudOff, Eye, EyeOff, KeyRound, RefreshCw, X } from 'lucide-react';
import type { CloudConfig, SyncStatus } from '../types';
import { getDefaultGasUrl } from '../utils/storage';
import { validateGasUrl } from '../utils/cloudSync';

interface CloudModalProps {
  open: boolean;
  config: CloudConfig | null;
  syncStatus: SyncStatus;
  lastError: string | null;
  isSyncing: boolean;
  onSaveAndSync: (config: CloudConfig) => Promise<void>;
  onChangePin: (oldPin: string, newPin: string) => Promise<boolean>;
  onDisconnect: () => void;
  onClose: () => void;
}

export function CloudModal({
  open,
  config,
  syncStatus,
  lastError,
  isSyncing,
  onSaveAndSync,
  onChangePin,
  onDisconnect,
  onClose,
}: CloudModalProps) {
  const [url, setUrl] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [showChangePin, setShowChangePin] = useState(false);
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [pinFormError, setPinFormError] = useState<string | null>(null);
  const [changingPin, setChangingPin] = useState(false);

  useEffect(() => {
    if (open) {
      setUrl(config?.url || getDefaultGasUrl());
      setPin(config?.pin || '');
      setShowPin(false);
      setFormError(null);
      setShowChangePin(false);
      setOldPin('');
      setNewPin('');
      setConfirmNewPin('');
      setPinFormError(null);
    }
  }, [open, config]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const urlErr = validateGasUrl(url);
    if (urlErr) {
      setFormError(urlErr);
      return;
    }
    const trimmedPin = pin.trim();
    if (trimmedPin.length < 4) {
      setFormError('PIN Rahasia minimal 4 karakter.');
      return;
    }

    await onSaveAndSync({ url: url.trim(), pin: trimmedPin });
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

  const statusText =
    syncStatus === 'synced'
      ? 'Tersinkron'
      : syncStatus === 'saving'
        ? 'Menyimpan...'
        : 'Offline / Menunggu Sinyal';

  const errorToShow = formError || lastError;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-modal-title"
      onClick={onClose}
    >
      <div
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h2 id="cloud-modal-title" className="text-base font-bold text-slate-900">
                Sinkronisasi Cloud
              </h2>
              <p className="text-xs text-slate-500">
                {config ? `Status: ${statusText}` : 'Mode Offline Murni (Lokal)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Tutup pengaturan Cloud"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label htmlFor="gas-url-input" className="mb-1 block text-xs font-semibold text-slate-700">
              URL Web App Google Apps Script
            </label>
            <input
              id="gas-url-input"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              autoComplete="off"
              spellCheck={false}
              className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Pastikan URL berakhiran <code className="rounded bg-slate-100 px-1">/exec</code>.
            </p>
          </div>

          <div>
            <label htmlFor="gas-pin-input" className="mb-1 block text-xs font-semibold text-slate-700">
              PIN Rahasia (min. 4 karakter)
            </label>
            <div className="relative">
              <input
                id="gas-pin-input"
                type={showPin ? 'text' : 'password'}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Buat atau masukkan PIN..."
                autoComplete="current-password"
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 pl-3 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPin((s) => !s)}
                className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200"
                aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
              >
                {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              Saat menghubungkan Cloud baru pertama kali, PIN yang Anda ketik otomatis menjadi PIN
              pengaman Cloud Anda.
            </p>
          </div>

          {errorToShow && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700">
              {errorToShow}
            </div>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="submit"
              disabled={isSyncing || changingPin}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 active:bg-teal-900 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Menyinkronkan...' : 'Simpan & Sinkronkan Sekarang'}</span>
            </button>

            {config && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isSyncing || changingPin}
                  onClick={() => {
                    setShowChangePin((v) => !v);
                    setPinFormError(null);
                  }}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 active:bg-slate-200 disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4 text-teal-700" />
                  <span>{showChangePin ? 'Tutup Ubah PIN' : 'Ubah PIN'}</span>
                </button>

                <button
                  type="button"
                  disabled={isSyncing || changingPin}
                  onClick={onDisconnect}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100 active:bg-red-200 disabled:opacity-60"
                >
                  <CloudOff className="h-4 w-4" />
                  <span>Putuskan Cloud</span>
                </button>
              </div>
            )}
          </div>
        </form>

        {/* Form Ubah PIN langsung dari aplikasi */}
        {config && showChangePin && (
          <form
            onSubmit={handleChangePinSubmit}
            className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
          >
            <h3 className="text-xs font-bold text-slate-800">Ubah PIN Cloud</h3>
            <input
              type="password"
              value={oldPin}
              onChange={(e) => setOldPin(e.target.value)}
              placeholder="PIN lama..."
              autoComplete="current-password"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
            />
            <input
              type="password"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="PIN baru (min. 4 karakter)..."
              autoComplete="new-password"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
            />
            <input
              type="password"
              value={confirmNewPin}
              onChange={(e) => setConfirmNewPin(e.target.value)}
              placeholder="Ulangi PIN baru..."
              autoComplete="new-password"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
            />

            {pinFormError && (
              <p className="text-xs font-medium text-red-600">{pinFormError}</p>
            )}

            <button
              type="submit"
              disabled={changingPin}
              className="flex h-10 w-full items-center justify-center rounded-lg bg-slate-800 px-3 text-xs font-semibold text-white hover:bg-slate-900 active:bg-black disabled:opacity-60"
            >
              {changingPin ? 'Menyimpan PIN Baru...' : 'Simpan PIN Baru'}
            </button>
          </form>
        )}

        <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
          Catatan selalu tersimpan lebih dulu di perangkat Anda agar tetap berjalan penuh tanpa
          sinyal. Saat sinyal tersedia, perubahan otomatis dikirim ke Cloud.
        </p>
      </div>
    </div>
  );
}
