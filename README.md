# Catatan Tabel Harian (PWA)

Aplikasi web **PWA (Progressive Web App)** catatan harian berbentuk tabel dengan desain **mobile-first** (nyaman dipakai satu jempol di HP Android maupun desktop), antarmuka **100% bahasa Indonesia**, bekerja **Offline-First** (tetap penuh berjalan saat mode pesawat), dilengkapi **rumus dasar spreadsheet**, **pewarnaan sel**, **geser urutan baris/kolom**, **ekspor Excel/PDF/CSV/WhatsApp**, serta **sinkronisasi Cloud otomatis dua arah multi-pengguna** melalui Google Sheets & Google Apps Script.

---

## Fitur Utama

### 1. Pencatatan Harian & Tabel Dual-Sticky
- **Dual-Sticky Table:** Baris Header menempel di atas, Kolom Pertama menempel di kiri, dan sel pojok kiri atas terkunci di kedua arah agar selalu terlihat saat scroll.
- **Auto-Save Instan:** Ketuk sel mana saja untuk langsung mengetik — seluruh isi langsung tersimpan ke perangkat (`localStorage`) tanpa tombol simpan manual.
- **Arsitektur "2 Laci" Berbasis ID Unik:** Kerangka tabel (`template`) dan isi harian (`entries`) disimpan terpisah memakai ID unik (`rowId__colId`). Mengganti nama atau menggeser urutan baris/kolom **tidak akan merusak atau menukar catatan di tanggal-tanggal lama**.
- **Navigasi Tanggal & Kalender Mini:** Tombol `<` (kemarin), tanggal aktif (`10 Des 2026`), `>` (besok), `Hari Ini`, serta popup kalender mini dengan **tanda titik** pada tanggal yang sudah memiliki catatan.
- **Alat Bantu Harian:** **Cari Cepat** untuk menyaring baris secara instan dan **Salin Kemarin** (1 klik menyalin seluruh isi & warna sel dari hari sebelumnya ke tanggal aktif, dengan konfirmasi bila tanggal aktif sudah terisi).

### 2. Mode Gembok Kerangka (🔒) & Geser Baris/Kolom
- **Default Terkunci:** Mencegah nama kolom/baris terubah tanpa sengaja saat mencatat cepat.
- **Saat Terbuka:**
  - Edit nama Header & Kolom Pertama secara langsung.
  - Tambah baris (`+ Baris`), tambah kolom (`+ Kolom`), atau hapus dengan modal konfirmasi.
  - **Geser Urutan Baris & Kolom:** Gunakan tombol panah cepat (`←` `→` / `↑` `↓`) atau tahan & seret pegangan `⠿` (mendukung layar sentuh HP & mouse).

### 3. Pewarnaan Sel & Rumus Dasar Spreadsheet
- **8 Pilihan Warna Sel Cepat:** Ketuk sel mana saja untuk memunculkan Bar Sel Aktif dengan palet warna (*Bening, Kuning, Hijau, Biru, Merah, Ungu, Oranye, Abu-abu*). Warna tersinkron ke Cloud dan ikut tampil pada hasil Ekspor PDF.
- **Rumus Dasar Spreadsheet (100% Lokal & Offline):**
  - Koordinat sel otomatis ditampilkan pada header kolom (`A`, `B`, `C`, ...) dan baris (`1`, `2`, `3`, ...).
  - Mendukung aritmetika (`+`, `-`, `*`, `/`, `^`, `%`, tanda kurung), pembanding (`=`, `<>`, `<`, `>`, `<=`, `>=`), pemisah argumen `,` maupun `;`, serta format angka Indonesia (`Rp 10.000`, `25.000`, `12,5`).
  - Dilengkapi tombol rumus cepat (`=SUM`, `=AVG`, `=MIN`, `=MAX`, `=COUNT`, `=IF`) dan fitur **ketuk sel lain** untuk menyisipkan koordinat sel secara otomatis saat menulis rumus.

### 4. Ekspor, WhatsApp & Backup (100% Client-Side)
Semua proses ekspor dijalankan langsung di perangkat (tetap berfungsi tanpa internet), dengan pilihan cakupan **Tanggal Aktif** atau **Semua Tanggal Terisi**:
- **Excel (`.xlsx`):** Menggunakan `xlsx` (SheetJS); jika memilih semua tanggal, setiap tanggal otomatis menjadi sheet terpisah.
- **PDF (`.pdf`):** Menggunakan `jspdf` + `jspdf-autotable` lengkap dengan judul tanggal dan warna sel.
- **CSV (`.csv`):** Unduh tabel tanggal aktif dalam format UTF-8 siap buka di Excel.
- **Bagikan PDF & Excel ke WhatsApp:** Memakai Web Share API (`navigator.share`) untuk langsung membuka menu Share Android/WhatsApp (otomatis unduh file jika browser desktop tidak mendukung).
- **Kirim Teks ke WhatsApp:** Mengubah catatan tanggal aktif menjadi pesan rapi dan membuka `wa.me`.
- **Backup & Restore (`.json`):** Unduh seluruh kerangka + catatan ke `.json`, dan pulihkan kembali kapan saja (otomatis sinkron penuh ke Cloud bila akun aktif).

### 5. Multi-User Cloud Sync Otomatis & PWA Offline-First
- **Login Multi-Pengguna (Nama Pengguna + PIN):** Satu aplikasi & satu Google Sheets bisa dipakai oleh banyak pengguna; data tiap pengguna tersimpan terpisah dan dilindungi hash `SHA-256 + salt`.
- **Sinkronisasi Otomatis Dua Arah:**
  - Kirim perubahan otomatis 1,5 detik setelah berhenti mengetik.
  - Kirim segera (`keepalive`) saat aplikasi di-minimize/ditutup.
  - Tarik pembaruan otomatis saat kembali ke aplikasi, saat sinyal kembali dari mode pesawat, serta cek berkala tiap 30 detik.
  - Penggabungan aman per kerangka & per tanggal dengan selalu memilih versi `updatedAt` paling baru.
- **PWA Siap Instal:** Tanpa CDN eksternal, precache penuh seluruh aset + modul ekspor (`workbox`), tombol instal 1-klik (`beforeinstallprompt`), dan pembaruan otomatis (`registerType: 'autoUpdate'`).

---

## Panduan Penggunaan Aplikasi

### 1. Masuk atau Daftar Akun Pertama Kali
1. Buka aplikasi → layar **Masuk / Daftar Akun Baru** akan muncul.
2. Jika baru pertama kali menggunakan, pilih tab **Daftar Akun Baru**:
   - Isi **Nama Pengguna** (3–32 karakter: huruf kecil, angka, `.`, `_`, atau `-`, contoh: `budi` atau `ani_01`).
   - Buat **PIN Rahasia** (minimal 4 karakter) lalu ulangi PIN.
   - Tekan **Daftar & Mulai Mencatat**.
3. Jika sudah punya akun (misal membuka dari perangkat kedua), pilih tab **Masuk**, masukkan Nama Pengguna & PIN yang sama — seluruh catatan Anda akan otomatis ditarik dari Cloud.
4. *(Opsional)* Jika ingin mencatat hanya di perangkat ini tanpa akun Cloud, ketuk **Gunakan Mode Offline Saja (Tanpa Akun)** di bagian bawah.

> Setelah masuk 1 kali, sesi Anda tersimpan di perangkat. Anda tetap bisa membuka dan mencatat penuh walau HP dalam **mode pesawat**.

### 2. Mengubah Struktur Tabel (Mode Gembok)
1. Ketuk tombol **Gembok (🔒)** di bar atas untuk membuka mode edit kerangka.
2. **Ubah Nama:** Ketuk langsung teks di header kolom atau kolom pertama untuk mengganti namanya.
3. **Tambah:** Ketuk tombol **+ Baris** atau **+ Kolom**.
4. **Geser Posisi:** Ketuk tombol panah (`←` `→` / `↑` `↓`) atau tahan & seret pegangan **`⠿`**.
5. **Hapus:** Ketuk ikon tempat sampah lalu konfirmasi.
6. Ketuk tombol **Gembok** lagi untuk mengunci kembali agar nyaman saat mencatat harian.

### 3. Mewarnai Sel & Memakai Rumus Spreadsheet
1. Ketuk sel mana saja → **Bar Sel Aktif (`fx`)** muncul tepat di atas tabel.
2. **Mewarnai Sel:** Ketuk salah satu bulatan warna di bar tersebut (ketuk warna putih paling kiri untuk menghapus warna).
3. **Menulis Rumus:** Awali isi sel dengan tanda `=` atau ketuk chip rumus cepat (`=SUM`, `=AVG`, dst.).

| Contoh Rumus | Fungsi |
|---|---|
| `=A1+B1` | Penjumlahan dua sel (`+`, `-`, `*`, `/`, `^`) |
| `=A1*10%` | Menghitung persentase |
| `=SUM(A1:A5)` atau `=JUMLAH(A1:A5)` | Menjumlahkan rentang sel |
| `=AVERAGE(B1:B5)` atau `=AVG(B1:B5)` | Menghitung rata-rata |
| `=MIN(A1:C1)` / `=MAX(A1:C1)` | Mencari nilai terkecil / terbesar |
| `=COUNT(A1:A5)` / `=COUNTA(A1:A5)` | Menghitung sel angka / sel terisi |
| `=ROUND(A1/B1; 2)` | Membulatkan hasil ke 2 angka desimal |
| `=IF(A1>=50000; "Tercapai"; "Belum")` | Kondisi logika Ya/Tidak |

> **Tips di HP:** Saat rumus Anda diakhiri `(`, `:`, `,`, `;`, atau operator seperti `+`, cukup **ketuk sel lain di tabel** untuk menyisipkan alamat selnya secara otomatis.

### 4. Mengganti PIN atau Keluar Akun
- Ketuk **ikon Awan (Cloud)** di bar atas untuk melihat status sinkron, menekan **Sinkronkan Sekarang**, membuka **Ubah PIN**, atau **Keluar Akun**.
- Saat **Keluar Akun**, perubahan terakhir dikirim dulu ke Cloud (bila online), lalu data lokal dibersihkan agar aman dipakai bergantian dengan akun lain di perangkat yang sama.

### 5. Memasang sebagai Aplikasi (PWA) di HP
- **Android (Chrome):** Ketuk tombol **Instal** di bar atas aplikasi (atau menu titik tiga `⋮` → **Instal aplikasi / Tambahkan ke layar utama**).
- **iPhone / iPad (Safari):** Ketuk tombol **Bagikan (Share)** → **Tambahkan ke Layar Utama (Add to Home Screen)**.

---

## Setup Backend Sendiri (Google Sheets + Apps Script)

Jika Anda ingin menjalankan aplikasi ini dengan database Google Sheets pribadi Anda sendiri:

1. Buat **Google Sheets** baru di Google Drive (biarkan isinya kosong — tab `Users`, `Meta`, dan `Entries` akan dibuat otomatis).
2. Klik menu **Extensions → Apps Script**.
3. Salin seluruh isi file [`gas/Code.gs`](gas/Code.gs) ke editor `Code.gs` lalu simpan (**Ctrl+S**).
4. Klik **Deploy → New deployment**:
   - **Select type:** `Web app`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
5. Klik **Deploy**, izinkan akses Google, lalu salin **Web App URL** (berakhiran `/exec`).
6. Pasang URL tersebut melalui Environment Variable `VITE_GAS_URL` di Vercel (atau di file `.env` lokal / `DEFAULT_GAS_URL` di `src/utils/storage.ts`).

> **Saat memperbarui kode `Code.gs` di kemudian hari:** gunakan **Deploy → Manage deployments → Edit (ikon pensil) → Version: New version → Deploy** agar URL `/exec` tetap sama.
>
> **Reset PIN pengguna (Admin):** jika ada pengguna yang lupa PIN, buka editor Apps Script lalu jalankan `resetUserPin('namauser', '1234')`. Data catatan tidak akan terhapus.

---

## Menjalankan Secara Lokal

### Prasyarat
- Node.js v18+ dan npm

### Langkah-langkah
```bash
# 1. Clone repositori
git clone https://github.com/kid2dtu/note-pwa.git
cd note-pwa

# 2. Instal dependensi (100% lokal, tanpa CDN)
npm install

# 3. (Opsional) Salin contoh env bila ingin memakai URL GAS sendiri
cp .env.example .env

# 4. Jalankan server development
npm run dev
```

Untuk membangun versi produksi & menguji PWA Service Worker secara lokal:
```bash
npm run build
npm run preview
```

---

## Deploy ke Vercel lewat GitHub

1. Fork atau push repositori ini ke akun GitHub Anda.
2. Masuk ke [Vercel](https://vercel.com) → **Add New → Project** → impor repositori ini.
3. Pengaturan build terdeteksi otomatis:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. *(Disarankan untuk repo publik)* Tambahkan Environment Variable di Vercel:
   - Key: `VITE_GAS_URL`
   - Value: `https://script.google.com/macros/s/<SCRIPT_ID>/exec`
5. Klik **Deploy**. File [`vercel.json`](vercel.json) sudah mengatur `Cache-Control: no-cache` pada `/sw.js` agar pembaruan PWA cepat masuk ke HP pengguna tanpa perlu instal ulang.

---

## Struktur Proyek

```text
├── gas/
│   └── Code.gs                 # Backend Google Apps Script (Multi-User + SHA-256 PIN)
├── public/
│   ├── apple-touch-icon.png    # Ikon iOS 180x180
│   ├── pwa-192x192.png         # Ikon PWA 192x192
│   └── pwa-512x512.png         # Ikon PWA 512x512
├── scripts/
│   └── generate-icons.mjs      # Skrip Node murni pembuat ikon PNG
├── src/
│   ├── components/
│   │   ├── CellToolbar.tsx     # Bar sel aktif: alamat sel, formula fx, 8 warna, chip rumus
│   │   ├── CloudModal.tsx      # Modal akun aktif, sinkron manual, ubah PIN, logout
│   │   ├── ConfirmModal.tsx    # Modal konfirmasi hapus/timpa/restore
│   │   ├── DatePickerModal.tsx # Kalender mini dengan indikator titik catatan
│   │   ├── ExportModal.tsx     # Menu ekspor Excel/PDF/CSV, share WA, backup/restore JSON
│   │   ├── LoginScreen.tsx     # Layar Masuk / Daftar Akun Baru pertama kali
│   │   ├── NoteTable.tsx       # Tabel dual-sticky, geser baris/kolom, auto-save
│   │   ├── Toast.tsx           # Notifikasi status singkat
│   │   └── TopBar.tsx          # Bar atas: akun/status Cloud, gembok, navigasi tanggal
│   ├── utils/
│   │   ├── cloudSync.ts        # Klien fetch anti-CORS GAS & logika merge per timestamp
│   │   ├── date.ts             # Utilitas tanggal & format bahasa Indonesia
│   │   ├── exportUtils.ts      # Ekspor Excel/PDF/CSV (lazy-loaded), WA & JSON
│   │   ├── formula.ts          # Parser & evaluator rumus spreadsheet (tanpa eval)
│   │   └── storage.ts          # Penyimpanan 2-laci localStorage & konfigurasi sesi
│   ├── App.tsx                 # Orkestrasi utama, autentikasi & auto-sync dua arah
│   ├── index.css               # Tailwind CSS v4 & optimasi sentuh mobile
│   ├── main.tsx                # Entry point & registrasi PWA Service Worker
│   └── types.ts                # Definisi tipe TypeScript
├── index.html                  # Bebas CDN eksternal
├── vercel.json                 # Header no-cache untuk /sw.js
└── vite.config.ts              # Konfigurasi Vite + Tailwind + vite-plugin-pwa
```

---

## Teknologi yang Digunakan

- **Frontend:** Vite, React, TypeScript, Tailwind CSS v4
- **Ikon:** `lucide-react`
- **Ekspor Dokumen (Client-Side & Lazy-Loaded):** `xlsx` (SheetJS), `jspdf`, `jspdf-autotable`
- **PWA & Offline:** `vite-plugin-pwa` (Workbox)
- **Backend Cloud (Gratis & Opsional):** Google Sheets + Google Apps Script

## Keamanan & Privasi

- **Nol CDN Eksternal:** Seluruh skrip, gaya, dan pustaka dibundel lokal agar aman dan 100% jalan saat offline.
- **PIN Ter-hash:** PIN tidak pernah disimpan dalam bentuk teks biasa di Google Sheets — server menyimpannya sebagai hash `SHA-256` dengan *salt* acak per pengguna.
- **Isolasi Multi-User:** Setiap permintaan Cloud selalu memverifikasi pasangan `username + PIN` dan hanya membaca/menulis baris milik akun tersebut.
- **Bebas Evaluasi Kode Berbahaya:** Engine rumus spreadsheet memakai parser ekspresi sendiri tanpa `eval()` atau `new Function()`.
