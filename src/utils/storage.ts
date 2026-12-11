import type {
  AppDataState,
  BackupPayload,
  CloudConfig,
  DailyEntryMap,
  EntriesByDate,
  EntriesUpdatedAt,
  PendingSync,
  TableTemplate,
} from '../types';

export const STORAGE_KEYS = {
  TEMPLATE: 'cth_template',
  TEMPLATE_UPDATED_AT: 'cth_template_updated_at',
  ENTRIES: 'cth_entries',
  ENTRIES_UPDATED_AT: 'cth_entries_updated_at',
  PENDING_SYNC: 'cth_pending_sync',
  CLOUD_CONFIG: 'cth_cloud_config',
  OFFLINE_MODE: 'cth_offline_mode',
} as const;

export function makeCellKey(rowId: string, colId: string): string {
  return `${rowId}__${colId}`;
}

export function generateId(prefix: 'col' | 'row'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createSampleTemplate(): TableTemplate {
  return {
    columns: [
      { id: 'col_target', label: 'Target' },
      { id: 'col_hasil', label: 'Hasil' },
      { id: 'col_catatan', label: 'Catatan' },
    ],
    rows: [
      { id: 'row_pagi', label: 'Rutinitas Pagi' },
      { id: 'row_kerja', label: 'Pekerjaan' },
      { id: 'row_belajar', label: 'Belajar' },
      { id: 'row_olahraga', label: 'Olahraga' },
      { id: 'row_keuangan', label: 'Keuangan' },
    ],
  };
}

export function createEmptyTemplate(): TableTemplate {
  return { columns: [], rows: [] };
}

export function hasEntryContent(entry?: DailyEntryMap | null): boolean {
  if (!entry) return false;
  return Object.entries(entry).some(
    ([key, val]) => !key.startsWith('__bg__') && typeof val === 'string' && val.trim().length > 0
  );
}

export function getFilledDates(entries: EntriesByDate): string[] {
  return Object.keys(entries)
    .filter((date) => hasEntryContent(entries[date]))
    .sort();
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadCloudConfig(): CloudConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CLOUD_CONFIG);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CloudConfig>;
    if (
      typeof parsed.username === 'string' &&
      parsed.username.trim() &&
      typeof parsed.pin === 'string' &&
      parsed.pin.trim()
    ) {
      return {
        url: getDefaultGasUrl(),
        username: parsed.username.trim().toLowerCase(),
        pin: parsed.pin,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCloudConfig(config: CloudConfig): void {
  localStorage.setItem(
    STORAGE_KEYS.CLOUD_CONFIG,
    JSON.stringify({
      url: config.url.trim(),
      username: config.username.trim().toLowerCase(),
      pin: config.pin,
    })
  );
  localStorage.removeItem(STORAGE_KEYS.OFFLINE_MODE);
}

export function clearCloudConfig(): void {
  localStorage.removeItem(STORAGE_KEYS.CLOUD_CONFIG);
}

export function loadOfflineModeFlag(): boolean {
  return localStorage.getItem(STORAGE_KEYS.OFFLINE_MODE) === '1';
}

export function setOfflineModeFlag(enabled: boolean): void {
  if (enabled) {
    localStorage.setItem(STORAGE_KEYS.OFFLINE_MODE, '1');
  } else {
    localStorage.removeItem(STORAGE_KEYS.OFFLINE_MODE);
  }
}

export function clearLocalNotesData(): void {
  localStorage.removeItem(STORAGE_KEYS.TEMPLATE);
  localStorage.removeItem(STORAGE_KEYS.TEMPLATE_UPDATED_AT);
  localStorage.removeItem(STORAGE_KEYS.ENTRIES);
  localStorage.removeItem(STORAGE_KEYS.ENTRIES_UPDATED_AT);
  localStorage.removeItem(STORAGE_KEYS.PENDING_SYNC);
}

export function createFreshSampleState(): AppDataState {
  const sampleTemplate = createSampleTemplate();
  const initialUpdatedAt = 1;
  saveTemplateToStorage(sampleTemplate, initialUpdatedAt);
  saveEntriesToStorage({}, {});
  savePendingSyncToStorage({ template: false, dates: [] });
  return {
    template: sampleTemplate,
    templateUpdatedAt: initialUpdatedAt,
    entries: {},
    entriesUpdatedAt: {},
    pendingSync: { template: false, dates: [] },
  };
}

export const DEFAULT_GAS_URL =
  'https://script.google.com/macros/s/AKfycbyt5-xbXMqKgYuw7bojk3qX5K-okXTcpHhv8tlHoV1A94Ktvl8JxhvZWwZz2zLYkQdS/exec';

export function getDefaultGasUrl(): string {
  const envUrl = import.meta.env.VITE_GAS_URL;
  const trimmed = typeof envUrl === 'string' ? envUrl.trim() : '';
  return trimmed || DEFAULT_GAS_URL;
}

export function isValidTemplate(value: unknown): value is TableTemplate {
  if (!value || typeof value !== 'object') return false;
  const t = value as Partial<TableTemplate>;
  if (!Array.isArray(t.columns) || !Array.isArray(t.rows)) return false;
  const validItem = (item: unknown) =>
    Boolean(
      item &&
        typeof item === 'object' &&
        typeof (item as { id?: unknown }).id === 'string' &&
        typeof (item as { label?: unknown }).label === 'string'
    );
  return t.columns.every(validItem) && t.rows.every(validItem);
}

export function loadInitialAppData(): AppDataState {
  const rawTemplate = localStorage.getItem(STORAGE_KEYS.TEMPLATE);
  const rawEntries = localStorage.getItem(STORAGE_KEYS.ENTRIES);
  const cloudConfig = loadCloudConfig();

  const parsedTemplate = safeJsonParse<TableTemplate | null>(rawTemplate, null);
  const parsedTemplateUpdatedAt = Number(localStorage.getItem(STORAGE_KEYS.TEMPLATE_UPDATED_AT) || '0') || 0;
  const parsedEntries = safeJsonParse<EntriesByDate>(rawEntries, {});
  const parsedEntriesUpdatedAt = safeJsonParse<EntriesUpdatedAt>(
    localStorage.getItem(STORAGE_KEYS.ENTRIES_UPDATED_AT),
    {}
  );
  const parsedPending = safeJsonParse<PendingSync>(localStorage.getItem(STORAGE_KEYS.PENDING_SYNC), {
    template: false,
    dates: [],
  });

  const isLocalStorageEmpty = !rawTemplate && !rawEntries;

  // Isi contoh awal hanya jika localStorage masih kosong dan Cloud belum terhubung
  if (isLocalStorageEmpty && !cloudConfig) {
    const sampleTemplate = createSampleTemplate();
    // Gunakan timestamp 1 agar bila nanti pengguna menyambung ke Cloud yang sudah punya data,
    // data Cloud tidak tertimpa oleh contoh awal yang belum pernah diedit.
    const initialUpdatedAt = 1;
    saveTemplateToStorage(sampleTemplate, initialUpdatedAt);
    saveEntriesToStorage({}, {});
    savePendingSyncToStorage({ template: false, dates: [] });

    return {
      template: sampleTemplate,
      templateUpdatedAt: initialUpdatedAt,
      entries: {},
      entriesUpdatedAt: {},
      pendingSync: { template: false, dates: [] },
    };
  }

  return {
    template: isValidTemplate(parsedTemplate) ? parsedTemplate : createEmptyTemplate(),
    templateUpdatedAt: parsedTemplateUpdatedAt,
    entries: parsedEntries && typeof parsedEntries === 'object' ? parsedEntries : {},
    entriesUpdatedAt:
      parsedEntriesUpdatedAt && typeof parsedEntriesUpdatedAt === 'object' ? parsedEntriesUpdatedAt : {},
    pendingSync: {
      template: Boolean(parsedPending?.template),
      dates: Array.isArray(parsedPending?.dates) ? parsedPending.dates : [],
    },
  };
}

function safeSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function saveTemplateToStorage(template: TableTemplate, updatedAt: number): boolean {
  const ok1 = safeSetItem(STORAGE_KEYS.TEMPLATE, JSON.stringify(template));
  const ok2 = safeSetItem(STORAGE_KEYS.TEMPLATE_UPDATED_AT, String(updatedAt));
  return ok1 && ok2;
}

export function saveEntriesToStorage(
  entries: EntriesByDate,
  entriesUpdatedAt: EntriesUpdatedAt
): boolean {
  const ok1 = safeSetItem(STORAGE_KEYS.ENTRIES, JSON.stringify(entries));
  const ok2 = safeSetItem(STORAGE_KEYS.ENTRIES_UPDATED_AT, JSON.stringify(entriesUpdatedAt));
  return ok1 && ok2;
}

export function savePendingSyncToStorage(pending: PendingSync): boolean {
  return safeSetItem(STORAGE_KEYS.PENDING_SYNC, JSON.stringify(pending));
}

const HEX_COLOR_TARGETS: Array<{ id: string; rgb: [number, number, number] }> = [
  { id: 'yellow', rgb: [254, 243, 199] },
  { id: 'green', rgb: [209, 250, 229] },
  { id: 'blue', rgb: [224, 242, 254] },
  { id: 'red', rgb: [255, 228, 230] },
  { id: 'purple', rgb: [237, 233, 254] },
  { id: 'orange', rgb: [255, 237, 213] },
  { id: 'gray', rgb: [226, 232, 240] },
];

const VALID_PRESET_IDS = new Set(HEX_COLOR_TARGETS.map((c) => c.id));

function mapExternalColorToPreset(rawColor: string): string {
  const trimmed = rawColor.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (VALID_PRESET_IDS.has(lower)) return lower;
  if (lower === 'transparent' || lower === 'none' || lower === '#fff' || lower === '#ffffff') {
    return '';
  }

  let hex = lower.startsWith('#') ? lower.slice(1) : '';
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  if (!/^[0-9a-f]{6}$/.test(hex)) return '';

  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);

  // Abaikan putih murni / hampir putih
  if (r >= 250 && g >= 250 && b >= 250) return '';

  let bestId = 'gray';
  let bestDist = Infinity;
  for (const target of HEX_COLOR_TARGETS) {
    const dr = r - target.rgb[0];
    const dg = g - target.rgb[1];
    const db = b - target.rgb[2];
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      bestId = target.id;
    }
  }
  return bestId;
}

export function validateBackupPayload(data: unknown): BackupPayload | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Partial<BackupPayload> & {
    columns?: unknown;
    rows?: unknown;
    cellColors?: Record<string, Record<string, unknown>>;
  };

  // Mendukung format native ({ template: { columns, rows }, entries })
  // DAN format lama/note-apk ({ columns, rows, entries, cellColors })
  const candidateTemplate = obj.template ?? {
    columns: obj.columns,
    rows: obj.rows,
  };
  if (!isValidTemplate(candidateTemplate)) return null;
  if (!obj.entries || typeof obj.entries !== 'object' || Array.isArray(obj.entries)) return null;

  const now = Date.now();
  const entries: EntriesByDate = {};
  const entriesUpdatedAt: EntriesUpdatedAt = {};

  for (const [date, rawRow] of Object.entries(obj.entries)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (!rawRow || typeof rawRow !== 'object' || Array.isArray(rawRow)) continue;
    const cleanRow: DailyEntryMap = {};
    for (const [k, v] of Object.entries(rawRow)) {
      if (typeof v === 'string') {
        cleanRow[k] = v;
      } else if (typeof v === 'number' && Number.isFinite(v)) {
        cleanRow[k] = String(v);
      }
    }
    entries[date] = cleanRow;
    const rawTs = obj.entriesUpdatedAt?.[date];
    entriesUpdatedAt[date] = typeof rawTs === 'number' && Number.isFinite(rawTs) ? rawTs : now;
  }

  // Konversi otomatis cellColors ({ "YYYY-MM-DD": { "rowId__colId": "#HEX" } }) ke format __bg__
  if (obj.cellColors && typeof obj.cellColors === 'object' && !Array.isArray(obj.cellColors)) {
    for (const [date, colorMap] of Object.entries(obj.cellColors)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      if (!colorMap || typeof colorMap !== 'object' || Array.isArray(colorMap)) continue;
      if (!entries[date]) {
        entries[date] = {};
        entriesUpdatedAt[date] = now;
      }
      for (const [cellKey, rawColor] of Object.entries(colorMap)) {
        if (typeof rawColor !== 'string') continue;
        const presetId = mapExternalColorToPreset(rawColor);
        if (presetId) {
          entries[date][`__bg__${cellKey}`] = presetId;
        }
      }
    }
  }

  return {
    version: typeof obj.version === 'number' ? obj.version : 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    template: candidateTemplate,
    templateUpdatedAt:
      typeof obj.templateUpdatedAt === 'number' && Number.isFinite(obj.templateUpdatedAt)
        ? obj.templateUpdatedAt
        : now,
    entries,
    entriesUpdatedAt,
  };
}
