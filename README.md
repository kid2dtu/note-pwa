> Language: **English** | [Bahasa Indonesia](README.id.md)

# Daily Table Notes (PWA)

A **mobile-first Progressive Web App (PWA)** for daily table-based notes (with a 100% Bahasa Indonesia user interface), engineered to be **Offline-First** (fully functional in airplane mode) and thumb-friendly on Android phones as well as desktop browsers. Packed with **spreadsheet formulas**, **cell coloring**, **multi-cell selection**, **row/column reordering**, **auto-fit column widths**, **Light/Dark/Auto themes**, **client-side Excel/PDF/CSV/WhatsApp export**, and **two-way automatic multi-user Cloud sync** powered by Google Sheets & Google Apps Script.

---

## Key Features

### 1. Daily Logging & Dual-Sticky Table
- **Dual-Sticky Layout:** Header row stays pinned at the top, the first column stays pinned on the left, and the top-left corner cell locks on both axes while scrolling.
- **Auto-Fit Column Widths:** Both the live table and exported `.xlsx` spreadsheets automatically adjust column widths to fit cell contents while keeping touch targets comfortable on mobile screens.
- **Instant Auto-Save & 15-Step Undo:** Tap any cell to type — every edit saves immediately to `localStorage` with no manual save button. Includes a 15-step **Undo** stack accessible from the top bar, Toast action buttons, and `Ctrl+Z`.
- **ID-Based "2-Drawer" Architecture:** Table structure (`template`) and daily cell values (`entries`) are stored separately using stable unique IDs (`rowId__colId`). Renaming or reordering rows/columns **never corrupts or shifts historical dates**.
- **Date Navigation & Mini Calendar:** `<` (previous day), active date button (`10 Des 2026`), `>` (next day), `Hari Ini` (Today), plus a mini calendar modal with **dot indicators** on dates that contain notes.
- **Daily Utilities:** Instant **Quick Search** to filter rows by label, one-tap **Copy Yesterday** (clones values & cell colors from the previous day with overwrite confirmation), and a **Smart Compact Mobile Header** that collapses the search row while editing a cell to give more vertical room above the virtual keyboard.

### 2. Structure Lock Mode (🔒) & Row/Column Reordering
- **Locked by Default:** Prevents accidental header or row label edits during fast daily note-taking.
- **When Unlocked:**
  - Inline edit column headers and row labels.
  - Add rows (`+ Baris`), add columns (`+ Kolom`), or delete them with a confirmation modal.
  - **Easy Reordering:** Use one-tap arrow buttons (`←` `→` / `↑` `↓`) or press-and-drag the `⠿` grip handle (works smoothly with both mobile touch and desktop mouse).

### 3. Cell Coloring, Mobile Numeric Keyboard & Spreadsheet Formulas
- **8 Quick Cell Colors:** Tap any cell to reveal the Active Cell Bar with an 8-color palette (*None, Yellow, Green, Blue, Red, Purple, Orange, Gray*). Colors sync to the Cloud and render inside exported PDFs.
- **Mobile-First Numeric Keyboard & Calculator Operator Bar:**
  - Opens the **numeric keyboard (`123` / `decimal`) by default** on mobile devices, paired with a one-tap **`123` / `ABC`** toggle to switch to letters anytime.
  - A quick operator strip (**`=`, `+`, `-`, `*`, `/`, `:`, `(`, `)`, `%`**) sits right above the numeric keyboard. Tapping `+ - * /` right after a plain number automatically prefixes `=` so it calculates immediately!
  - Quick **`↓`** (next row) and **`→`** (next column) buttons advance between cells without dismissing the mobile keyboard (desktop supports `Enter`, `Tab`, `Shift+Tab`, and `Esc`).
- **Built-in Spreadsheet Formula Engine (100% Local & Offline):**
  - Displays column letters (`A`, `B`, `C`, ...) and row numbers (`1`, `2`, `3`, ...) automatically.
  - Supports arithmetic (`+`, `-`, `*`, `/`, `^`, `%`, parentheses with auto-closing), comparisons (`=`, `<>`, `<`, `>`, `<=`, `>=`), both `,` and `;` argument separators, and Indonesian currency/number formats (`Rp 10.000`, `25.000`, `12,5`).
  - Includes quick formula chips (`=SUM`, `=AVG`, `=MIN`, `=MAX`, `=COUNT`, `=IF`) and **tap-to-insert cell references** while writing formulas.

### 4. Multi-Cell Selection & Batch Actions
- **How to Select:** Long-press any non-editing cell (~0.4s) on mobile, tap **Pilih (☑)** in the Active Cell Bar, or use `Ctrl+Click` / `Shift+Click` (rectangular range) on desktop.
- **Batch Operations:**
  - **Cross-Date Copy & Paste:** Copy blocks of cells (preserving relative layout and cell colors, plus TSV text to the system clipboard for Excel/WhatsApp) and paste into another location or even another date.
  - **Batch Clear & Batch Color:** Clear values or apply any color to all selected cells in one tap (with instant **Undo**).
  - **Live Numeric Summary:** Selecting 2 or more numeric cells automatically shows their **Total (Sum)** and **Average** right in the selection bar.

### 5. Export, WhatsApp Sharing & Backup (100% Client-Side)
All exports run locally on-device (fully functional offline) with a choice of **Active Date** or **All Filled Dates**:
- **Excel (`.xlsx`):** Powered by `xlsx` (SheetJS) with auto-fit column widths; exports each filled date into its own sheet when choosing all dates.
- **PDF (`.pdf`):** Powered by `jspdf` + `jspdf-autotable` with date headers, evaluated formula results, and cell background colors.
- **CSV (`.csv`):** UTF-8 CSV download for the active date.
- **Share PDF & Excel to WhatsApp:** Uses the Web Share API (`navigator.share`) to open the native Android/WhatsApp share sheet (automatically falls back to downloading the file on unsupported desktop browsers).
- **Send Text to WhatsApp:** Formats the active date's table into a clean chat message and opens `wa.me`.
- **JSON Backup & Restore (`.json`):** Export the entire template + all entries as `.json` and restore anytime (automatically triggers a full Cloud sync when logged in).

### 6. Light/Dark/Auto Theme, Multi-User Cloud Sync & Offline-First PWA
- **Theme Modes (Light / Dark / System Auto):** Follows device appearance in real time, prevents white flash on launch (*anti-flash* script), and updates the Android status bar `theme-color`.
- **Multi-User Accounts (Username + PIN):** A single deployment and Google Sheet can serve multiple users with fully isolated data and `SHA-256 + salt` hashed PINs.
- **Two-Way Automatic Cloud Sync:**
  - Auto-pushes edits 1.5 seconds after typing stops.
  - Flushes pending changes immediately (`keepalive`) when the app is minimized or closed.
  - Auto-pulls updates when returning to the app, when coming back online, and every 30 seconds while active.
  - Safe timestamp-based merging (`updatedAt`) per template and per date.
- **Installable PWA:** Zero external CDNs, full Workbox asset & lazy-chunk precaching, one-tap install button (`beforeinstallprompt`), and automatic updates (`registerType: 'autoUpdate'`).

---

## User Guide

### 1. First-Time Login or Registration
1. Open the app — the **Login / Register** screen appears on first launch.
2. To create a new account, switch to **Daftar Akun Baru** (Register):
   - Enter a **Username** (3–32 characters: lowercase letters, numbers, `.`, `_`, or `-`, e.g. `budi` or `ani_01`).
   - Choose a **Secret PIN** (minimum 4 characters) and confirm it.
   - Tap **Daftar & Mulai Mencatat**.
3. On a second device, choose **Masuk** (Login) and enter the same Username & PIN — all your notes sync down automatically.
4. *(Optional)* To use the app strictly on-device without a Cloud account, tap **Gunakan Mode Offline Saja (Tanpa Akun)** at the bottom.

> Once signed in, your session stays stored locally so the app opens directly to your notes even in **airplane mode**.

### 2. Editing Table Structure (Lock Mode)
1. Tap the **Lock (🔒)** button in the top bar to unlock structure editing.
2. **Rename:** Tap any column header or first-column label to edit its text inline.
3. **Add:** Tap **+ Baris** (Add Row) or **+ Kolom** (Add Column).
4. **Reorder:** Tap the arrow buttons (`←` `→` / `↑` `↓`) or drag the **`⠿`** grip handle.
5. **Delete:** Tap the trash icon and confirm.
6. Tap the **Lock** button again to lock the structure back for distraction-free daily entry.

### 3. Cell Coloring, Numeric Keyboard & Formulas
1. Tap any cell — the **Active Cell Bar (`fx`)** appears above the table and opens the mobile numeric keyboard (`123`) by default.
2. **Switch Keyboard:** Tap **`123` / `ABC`** to toggle between numeric and text keyboards.
3. **Quick Cell Navigation:** Tap **`↓`** or **`→`** (or press **Enter** / **Tab**) to step to the next cell without closing the mobile keyboard.
4. **Color a Cell:** Tap any color dot in the palette bar (tap the leftmost white swatch to clear color).
5. **Write Formulas:** Start with **`=`**, tap an operator (`+`, `-`, `*`, `/`) after a number, or tap a formula chip (`=SUM`, `=AVG`, etc.).

| Formula Example | Description |
|---|---|
| `=A1+B1` | Basic arithmetic (`+`, `-`, `*`, `/`, `^`) |
| `=A1*10%` | Percentage calculation |
| `=SUM(A1:A5)` or `=JUMLAH(A1:A5)` | Sum of a cell range |
| `=AVERAGE(B1:B5)` or `=AVG(B1:B5)` | Average of a cell range |
| `=MIN(A1:C1)` / `=MAX(A1:C1)` | Minimum / maximum value |
| `=COUNT(A1:A5)` / `=COUNTA(A1:A5)` | Count numeric / non-empty cells |
| `=ROUND(A1/B1; 2)` | Round to 2 decimal places |
| `=IF(A1>=50000; "Tercapai"; "Belum")` | Conditional logic |

> **Mobile Tip:** Whenever a formula ends with `(`, `:`, `,`, `;`, or an operator such as `+`, simply **tap another cell in the table** to insert its cell coordinate automatically.

### 4. Multi-Cell Selection & Undo
1. **Long-press** any non-editing cell on mobile, or tap **Pilih (☑)** in the Active Cell Bar.
2. Tap additional cells to select/deselect (or tap **Semua** to select all visible cells). Selecting 2+ numeric cells immediately displays their **Total** and **Average**.
3. Tap **Salin** (Copy), **Tempel** (Paste — works across dates), **Hapus** (Clear), or pick a color to style all selected cells at once.
4. Made a mistake? Tap **Urungkan** on the Toast notification or the **Undo (↺)** icon in the top bar (`Ctrl+Z` on desktop).

### 5. Switching Theme, Changing PIN, or Logging Out
- Tap the **Theme icon** (`Monitor` / `Sun` / `Moon`) in the top bar or open the **Cloud icon** modal to pick **Terang (Light) | Gelap (Dark) | Otomatis (Auto)**.
- Inside the **Cloud** modal you can also trigger **Sinkronkan Sekarang** (Sync Now), **Ubah PIN** (Change PIN), or **Keluar Akun** (Logout).
- Logging out automatically flushes pending edits when online (or warns you if offline with unsynced edits) and clears local session data so shared devices stay private.

### 6. Installing as a PWA on Mobile
- **Android (Chrome):** Tap the **Instal** button in the top bar (or open Chrome menu `⋮` → **Install app / Add to Home screen**).
- **iOS (Safari):** Tap **Share** → **Add to Home Screen**.

---

## Self-Hosting Backend Setup (Google Sheets + Apps Script)

To run this app against your own private Google Sheet database:

1. Create a new blank **Google Sheet** in Google Drive (the `Users`, `Meta`, and `Entries` tabs are created automatically on first sync).
2. Open **Extensions → Apps Script**.
3. Copy the entire contents of [`gas/Code.gs`](gas/Code.gs) into `Code.gs` and save (**Ctrl+S**).
4. Click **Deploy → New deployment**:
   - **Select type:** `Web app`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
5. Click **Deploy**, authorize the script, and copy the **Web App URL** (ending in `/exec`).
6. Set that URL via the `VITE_GAS_URL` environment variable in Vercel (or in your local `.env` / `DEFAULT_GAS_URL` in `src/utils/storage.ts`).

> **Updating `Code.gs` later:** Use **Deploy → Manage deployments → Edit (pencil icon) → Version: New version → Deploy** so your `/exec` URL stays unchanged.
>
> **Resetting a forgotten user PIN (Sheet Owner):** Open the Apps Script editor and run `resetUserPin('username', '1234')` (or use the `Admin Catatan → Reset PIN Pengguna...` menu in Google Sheets). The user's notes remain intact.

---

## Running Locally

### Prerequisites
- Node.js v18+ and npm

### Steps
```bash
# 1. Clone the repository
git clone https://github.com/kid2dtu/note-pwa.git
cd note-pwa

# 2. Install dependencies (100% local, zero CDNs)
npm install

# 3. (Optional) Copy env example if pointing to your own GAS URL
cp .env.example .env

# 4. Start the development server
npm run dev
```

To create a production build and preview the PWA Service Worker locally:
```bash
npm run build
npm run preview
```

---

## Deploying to Vercel via GitHub

1. Fork or push this repository to your GitHub account.
2. Go to [Vercel](https://vercel.com) → **Add New → Project** → import the repository.
3. Build settings are auto-detected:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. *(Recommended for public repos)* Add an Environment Variable in Vercel:
   - Key: `VITE_GAS_URL`
   - Value: `https://script.google.com/macros/s/<SCRIPT_ID>/exec`
5. Click **Deploy**. [`vercel.json`](vercel.json) configures `Cache-Control: no-cache` on `/sw.js` so PWA updates propagate quickly to installed mobile apps without reinstalling.

---

## Project Structure

```text
├── gas/
│   └── Code.gs                 # Google Apps Script backend (Multi-User + SHA-256 PINs)
├── public/
│   ├── apple-touch-icon.png    # iOS 180x180 icon
│   ├── pwa-192x192.png         # PWA 192x192 icon
│   └── pwa-512x512.png         # PWA 512x512 icon
├── scripts/
│   └── generate-icons.mjs      # Pure Node.js PNG icon generator
├── src/
│   ├── components/
│   │   ├── CellToolbar.tsx     # Active cell bar (fx, operators, 123/ABC, colors) & Multi-Select
│   │   ├── CloudModal.tsx      # Account modal, theme selector, manual sync, change PIN, logout
│   │   ├── ConfirmModal.tsx    # Reusable confirmation dialog (delete/overwrite/restore/logout)
│   │   ├── DatePickerModal.tsx # Mini calendar with filled-date dot indicators
│   │   ├── ExportModal.tsx     # Excel/PDF/CSV export, WhatsApp share, JSON backup/restore
│   │   ├── LoginScreen.tsx     # First-time Login / Register screen
│   │   ├── NoteTable.tsx       # Dual-sticky table, auto-fit widths, reorder, multi-select
│   │   ├── Toast.tsx           # Status toast notifications with one-tap Undo action
│   │   └── TopBar.tsx          # Sticky top bar: Cloud status, theme, Undo, lock, date controls
│   ├── utils/
│   │   ├── cloudSync.ts        # Anti-CORS GAS client & timestamp-based merge logic
│   │   ├── date.ts             # Local date helpers & Indonesian date formatting
│   │   ├── exportUtils.ts      # Lazy-loaded Excel/PDF/CSV exporters, WhatsApp & JSON backup
│   │   ├── formula.ts          # Safe spreadsheet formula parser & evaluator (no eval)
│   │   ├── storage.ts          # 2-drawer localStorage persistence & session helpers
│   │   └── theme.ts            # Light / Dark / System theme manager
│   ├── App.tsx                 # Main orchestrator: auth, Undo history & two-way auto-sync
│   ├── index.css               # Tailwind CSS v4 (dark variant) & mobile touch optimizations
│   ├── main.tsx                # Entry point & PWA Service Worker registration
│   └── types.ts                # TypeScript type definitions
├── index.html                  # Zero external CDNs + anti-flash theme script
├── vercel.json                 # SPA rewrites & no-cache header for /sw.js
└── vite.config.ts              # Vite + Tailwind + vite-plugin-pwa configuration
```

---

## Tech Stack

- **Frontend:** Vite, React, TypeScript, Tailwind CSS v4
- **Icons:** `lucide-react`
- **Client-Side Document Export (Lazy-Loaded):** `xlsx` (SheetJS), `jspdf`, `jspdf-autotable`
- **PWA & Offline Caching:** `vite-plugin-pwa` (Workbox)
- **Cloud Backend (Free & Optional):** Google Sheets + Google Apps Script

## Security & Privacy

- **Zero External CDNs:** All scripts, styles, and libraries are bundled locally for security and 100% offline reliability.
- **Hashed PINs:** PINs are never stored in plain text in Google Sheets — the backend stores a salted `SHA-256` hash per user.
- **Multi-User Isolation:** Every Cloud request verifies the `username + PIN` pair and only reads/writes rows belonging to that account.
- **No Arbitrary Code Execution:** The spreadsheet formula engine uses a dedicated expression parser without `eval()` or `new Function()`.

## License

This project is open-source and licensed under the [MIT License](LICENSE).
