import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { getDefaultGasUrl } from '../utils/storage';
import {
  adminDeleteUser,
  adminListUsers,
  adminResetUserPin,
  type AdminUserSummary,
} from '../utils/cloudSync';
import { ConfirmModal } from './ConfirmModal';
import { Toast, type ToastMessage } from './Toast';

function formatJoinDate(ts: number): string {
  if (!ts) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(ts));
  } catch {
    return '-';
  }
}

export default function AdminPanel() {
  const gasUrl = useMemo(() => getDefaultGasUrl(), []);
  const [secretInput, setSecretInput] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [verifiedSecret, setVerifiedSecret] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [query, setQuery] = useState('');

  const [resetTarget, setResetTarget] = useState<string | null>(null);
  const [newPin, setNewPin] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    setToast({ id: Date.now(), text, tone });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Cegah mesin pencari mengindeks halaman admin
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => {
      document.head.removeChild(meta);
    };
  }, []);

  const loadUsers = useCallback(
    async (secret: string) => {
      setLoading(true);
      setAuthError(null);
      try {
        const list = await adminListUsers(gasUrl, secret);
        setUsers(list);
        setVerifiedSecret(secret);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal memverifikasi Sandi Admin.';
        setAuthError(msg);
        return false;
      } finally {
        setLoading(false);
      }
    },
    [gasUrl]
  );

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = secretInput.trim();
    if (clean.length < 6) {
      setAuthError('Masukkan Sandi Panel Admin (minimal 6 karakter).');
      return;
    }
    const ok = await loadUsers(clean);
    if (ok) {
      setSecretInput('');
      notify('Akses Panel Admin dibuka.', 'success');
    }
  };

  const handleResetPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifiedSecret || !resetTarget) return;
    setResetError(null);

    const cleanPin = newPin.trim();
    if (cleanPin.length < 4) {
      setResetError('PIN baru minimal 4 karakter.');
      return;
    }

    setResetBusy(true);
    try {
      await adminResetUserPin(gasUrl, verifiedSecret, resetTarget, cleanPin);
      notify(`PIN akun @${resetTarget} berhasil direset.`, 'success');
      setResetTarget(null);
      setNewPin('');
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Gagal mereset PIN.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!verifiedSecret || !deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setLoading(true);
    try {
      await adminDeleteUser(gasUrl, verifiedSecret, target);
      setUsers((prev) => prev.filter((u) => u.username !== target));
      notify(`Akun @${target} beserta seluruh catatannya telah dihapus.`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus akun.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => u.username.toLowerCase().includes(q));
  }, [query, users]);

  // Layar Verifikasi Sandi Admin (sebelum terverifikasi server)
  if (!verifiedSecret) {
    return (
      <div className="flex min-h-[100dvh] w-full flex-col items-center justify-center bg-slate-900 px-4 py-6 text-slate-100">
        <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-slate-950 p-6 shadow-2xl">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-700/20 text-teal-400 ring-1 ring-teal-500/40">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h1 className="mt-3 text-lg font-bold text-white">Panel Admin</h1>
            <p className="mt-1 text-xs text-slate-400">
              Area terbatas. Masukkan Sandi Admin untuk melanjutkan.
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="mt-5 space-y-3.5">
            <div className="relative">
              <input
                type={showSecret ? 'text' : 'password'}
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder="Sandi Panel Admin..."
                autoComplete="off"
                autoFocus
                className="h-11 w-full rounded-xl border border-slate-700 bg-slate-900 pl-3.5 pr-11 text-sm text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowSecret((s) => !s)}
                className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800"
                aria-label={showSecret ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
              >
                {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {authError && (
              <div className="rounded-xl border border-red-900/80 bg-red-950/60 px-3 py-2.5 text-xs font-medium text-red-300">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-500 active:bg-teal-700 disabled:opacity-60"
            >
              <span>{loading ? 'Memverifikasi...' : 'Masuk Panel Admin'}</span>
            </button>
          </form>
        </div>
        <Toast toast={toast} />
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-slate-900 text-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-teal-400" />
            <div>
              <h1 className="text-sm font-bold leading-tight">Panel Admin Catatan</h1>
              <p className="text-[11px] text-slate-400">{users.length} pengguna terdaftar</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadUsers(verifiedSecret)}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-slate-800 px-3 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Muat Ulang</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setVerifiedSecret(null);
                setUsers([]);
                window.location.href = '/';
              }}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-red-600/90 px-3 text-xs font-semibold text-white hover:bg-red-600"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-4">
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama pengguna..."
            className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
          />
        </div>

        {filteredUsers.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            {query ? `Tidak ditemukan akun dengan kata "${query}".` : 'Belum ada pengguna terdaftar.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredUsers.map((u) => (
              <div
                key={u.username}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700">
                    <User className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">@{u.username}</p>
                    <p className="text-xs text-slate-500">
                      Daftar: {formatJoinDate(u.createdAt)} · {u.entryDays} hari catatan
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setResetTarget(u.username);
                      setNewPin('');
                      setResetError(null);
                    }}
                    className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800 sm:flex-none"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Reset PIN</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(u.username)}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 hover:bg-red-100"
                    aria-label={`Hapus akun ${u.username}`}
                    title="Hapus akun permanen"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Modal Reset PIN User */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-3"
          onClick={() => setResetTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Reset PIN @{resetTarget}
              </h2>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Masukkan PIN baru sementara untuk akun ini. Seluruh catatan pengguna tetap aman.
            </p>

            <form onSubmit={handleResetPinSubmit} className="mt-4 space-y-3">
              <input
                type="text"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="PIN baru (min. 4 karakter)..."
                autoFocus
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
              {resetError && <p className="text-xs font-medium text-red-600">{resetError}</p>}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="h-11 flex-1 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={resetBusy}
                  className="h-11 flex-1 rounded-xl bg-teal-700 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {resetBusy ? 'Menyimpan...' : 'Simpan PIN'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Hapus Akun @${deleteTarget ?? ''}?`}
        description="Akun ini beserta seluruh kerangka tabel dan semua catatan hariannya di Cloud akan dihapus permanen dan tidak bisa dikembalikan."
        confirmLabel="Ya, Hapus Permanen"
        danger
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <Toast toast={toast} />
    </div>
  );
}
