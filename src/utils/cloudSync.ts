import type {
  AppDataState,
  CloudConfig,
  CloudLoadResponse,
  CloudSaveResponse,
  DailyEntryMap,
  EntriesByDate,
  EntriesUpdatedAt,
  TableTemplate,
} from '../types';
import { isValidTemplate } from './storage';

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): string | null {
  const cleaned = normalizeUsername(raw);
  if (!cleaned) return 'Nama pengguna wajib diisi.';
  if (cleaned.length < 3 || cleaned.length > 32) {
    return 'Nama pengguna harus 3 sampai 32 karakter.';
  }
  if (!/^[a-z0-9._-]+$/.test(cleaned)) {
    return 'Nama pengguna hanya boleh huruf, angka, titik (.), garis bawah (_), atau tanda hubung (-).';
  }
  return null;
}

export function validateGasUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return 'URL Web App Google Apps Script wajib diisi.';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return 'Format URL tidak valid.';
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return 'URL harus diawali https://.';
  }
  if (!parsed.pathname.endsWith('/exec')) {
    return 'URL Web App Google Apps Script harus berakhiran /exec.';
  }
  return null;
}

async function postGas<T extends { ok?: boolean; error?: string; message?: string }>(
  url: string,
  payload: Record<string, unknown>,
  options?: { keepalive?: boolean }
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      keepalive: options?.keepalive,
    });
  } catch {
    throw new Error('Gagal terhubung ke Cloud. Periksa koneksi internet atau URL Web App.');
  }

  if (!response.ok) {
    throw new Error(`Server Cloud menolak permintaan (HTTP ${response.status}). Periksa URL /exec.`);
  }

  let data: T;
  try {
    const text = await response.text();
    data = JSON.parse(text) as T;
  } catch {
    throw new Error(
      'Respons Cloud tidak valid. Pastikan Web App Google Apps Script sudah di-deploy untuk "Anyone".'
    );
  }

  if (!data || data.ok === false) {
    const rawMsg = data?.error || data?.message || '';
    if (/pin|auth|unauthorized|forbidden|salah/i.test(rawMsg)) {
      throw new Error(rawMsg || 'PIN Rahasia salah. Periksa kembali PIN Anda.');
    }
    throw new Error(rawMsg || 'Permintaan Cloud gagal diproses.');
  }

  return data;
}

export async function cloudRegister(config: CloudConfig): Promise<CloudLoadResponse> {
  return postGas<CloudLoadResponse>(config.url, {
    username: normalizeUsername(config.username),
    pin: config.pin,
    action: 'register',
  });
}

export async function cloudLoad(config: CloudConfig): Promise<CloudLoadResponse> {
  return postGas<CloudLoadResponse>(config.url, {
    username: normalizeUsername(config.username),
    pin: config.pin,
    action: 'load',
  });
}

export async function cloudSaveTemplate(
  config: CloudConfig,
  template: TableTemplate,
  updatedAt: number,
  options?: { keepalive?: boolean }
): Promise<CloudSaveResponse> {
  return postGas<CloudSaveResponse>(
    config.url,
    {
      username: normalizeUsername(config.username),
      pin: config.pin,
      action: 'save_template',
      template,
      updatedAt,
    },
    options
  );
}

export async function cloudSaveEntry(
  config: CloudConfig,
  date: string,
  entry: DailyEntryMap,
  updatedAt: number,
  options?: { keepalive?: boolean }
): Promise<CloudSaveResponse> {
  return postGas<CloudSaveResponse>(
    config.url,
    {
      username: normalizeUsername(config.username),
      pin: config.pin,
      action: 'save_entry',
      date,
      entry,
      updatedAt,
    },
    options
  );
}

export async function cloudSaveAll(
  config: CloudConfig,
  template: TableTemplate,
  entries: EntriesByDate,
  updatedAt: number
): Promise<CloudSaveResponse> {
  return postGas<CloudSaveResponse>(config.url, {
    username: normalizeUsername(config.username),
    pin: config.pin,
    action: 'save_all',
    template,
    entries,
    updatedAt,
  });
}

export async function cloudChangePin(
  config: CloudConfig,
  newPin: string
): Promise<CloudSaveResponse> {
  return postGas<CloudSaveResponse>(config.url, {
    username: normalizeUsername(config.username),
    pin: config.pin,
    newPin,
    action: 'change_pin',
  });
}

export interface AdminUserSummary {
  username: string;
  createdAt: number;
  entryDays: number;
}

interface AdminListResponse extends CloudSaveResponse {
  users?: AdminUserSummary[];
}

export async function adminListUsers(
  url: string,
  adminSecret: string
): Promise<AdminUserSummary[]> {
  const resp = await postGas<AdminListResponse>(url, {
    action: 'admin_list_users',
    adminSecret,
  });
  return Array.isArray(resp.users) ? resp.users : [];
}

export async function adminResetUserPin(
  url: string,
  adminSecret: string,
  targetUsername: string,
  newPin: string
): Promise<CloudSaveResponse> {
  return postGas<CloudSaveResponse>(url, {
    action: 'admin_reset_pin',
    adminSecret,
    targetUsername: normalizeUsername(targetUsername),
    newPin,
  });
}

export async function adminDeleteUser(
  url: string,
  adminSecret: string,
  targetUsername: string
): Promise<CloudSaveResponse> {
  return postGas<CloudSaveResponse>(url, {
    action: 'admin_delete_user',
    adminSecret,
    targetUsername: normalizeUsername(targetUsername),
  });
}

export interface MergeResult {
  merged: AppDataState;
  cloudIsEmpty: boolean;
  pushTemplate: boolean;
  pushDates: string[];
}

export function mergeCloudAndLocal(local: AppDataState, cloud: CloudLoadResponse): MergeResult {
  const cloudTemplateValid = isValidTemplate(cloud.template);
  const cloudHasTemplate =
    cloudTemplateValid &&
    ((cloud.template?.columns.length ?? 0) > 0 || (cloud.template?.rows.length ?? 0) > 0);
  const cloudEntries: EntriesByDate =
    cloud.entries && typeof cloud.entries === 'object' ? cloud.entries : {};
  const cloudEntriesUpdatedAt: EntriesUpdatedAt =
    cloud.entriesUpdatedAt && typeof cloud.entriesUpdatedAt === 'object'
      ? cloud.entriesUpdatedAt
      : {};
  const cloudTemplateUpdatedAt =
    typeof cloud.templateUpdatedAt === 'number' && Number.isFinite(cloud.templateUpdatedAt)
      ? cloud.templateUpdatedAt
      : 0;

  const cloudHasAnyEntry = Object.keys(cloudEntries).length > 0;
  const cloudIsEmpty = !cloudHasTemplate && !cloudHasAnyEntry;

  if (cloudIsEmpty) {
    const now = Date.now();
    const localHasData =
      local.template.columns.length > 0 ||
      local.template.rows.length > 0 ||
      Object.keys(local.entries).length > 0;
    return {
      merged: {
        ...local,
        templateUpdatedAt:
          local.templateUpdatedAt > 1 ? local.templateUpdatedAt : localHasData ? now : 0,
        pendingSync: { template: false, dates: [] },
      },
      cloudIsEmpty: true,
      pushTemplate: false,
      pushDates: [],
    };
  }

  let finalTemplate = local.template;
  let finalTemplateUpdatedAt = local.templateUpdatedAt;
  let pushTemplate = false;

  if (cloudHasTemplate && cloudTemplateUpdatedAt >= local.templateUpdatedAt) {
    finalTemplate = cloud.template as TableTemplate;
    finalTemplateUpdatedAt = cloudTemplateUpdatedAt;
  } else if (
    (local.template.columns.length > 0 || local.template.rows.length > 0) &&
    local.templateUpdatedAt > cloudTemplateUpdatedAt
  ) {
    pushTemplate = true;
  } else if (cloudHasTemplate) {
    finalTemplate = cloud.template as TableTemplate;
    finalTemplateUpdatedAt = cloudTemplateUpdatedAt;
  }

  const allDates = new Set<string>([
    ...Object.keys(local.entries),
    ...Object.keys(cloudEntries),
  ]);

  const finalEntries: EntriesByDate = {};
  const finalEntriesUpdatedAt: EntriesUpdatedAt = {};
  const pushDates: string[] = [];

  for (const date of allDates) {
    const localTs = local.entriesUpdatedAt[date] || 0;
    const cloudTs = cloudEntriesUpdatedAt[date] || 0;
    const hasLocal = Object.prototype.hasOwnProperty.call(local.entries, date);
    const hasCloud = Object.prototype.hasOwnProperty.call(cloudEntries, date);

    if (hasLocal && (!hasCloud || localTs > cloudTs)) {
      finalEntries[date] = local.entries[date];
      finalEntriesUpdatedAt[date] = localTs || Date.now();
      pushDates.push(date);
    } else if (hasCloud) {
      finalEntries[date] = cloudEntries[date];
      finalEntriesUpdatedAt[date] = cloudTs;
    }
  }

  for (const pendingDate of local.pendingSync.dates) {
    const localTs = local.entriesUpdatedAt[pendingDate] || 0;
    const cloudTs = cloudEntriesUpdatedAt[pendingDate] || 0;
    if (localTs >= cloudTs && !pushDates.includes(pendingDate) && finalEntries[pendingDate]) {
      pushDates.push(pendingDate);
    }
  }

  return {
    merged: {
      template: finalTemplate,
      templateUpdatedAt: finalTemplateUpdatedAt,
      entries: finalEntries,
      entriesUpdatedAt: finalEntriesUpdatedAt,
      pendingSync: {
        template: pushTemplate,
        dates: pushDates,
      },
    },
    cloudIsEmpty: false,
    pushTemplate,
    pushDates,
  };
}
