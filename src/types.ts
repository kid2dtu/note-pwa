export interface TemplateItem {
  id: string;
  label: string;
}

export interface TableTemplate {
  columns: TemplateItem[];
  rows: TemplateItem[];
}

export type DailyEntryMap = Record<string, string>;

export type EntriesByDate = Record<string, DailyEntryMap>;

export type EntriesUpdatedAt = Record<string, number>;

export interface PendingSync {
  template: boolean;
  dates: string[];
}

export interface CloudConfig {
  url: string;
  username: string;
  pin: string;
}

export type SyncStatus = 'synced' | 'saving' | 'offline';

export type ExportScope = 'active' | 'all';

export interface AppDataState {
  template: TableTemplate;
  templateUpdatedAt: number;
  entries: EntriesByDate;
  entriesUpdatedAt: EntriesUpdatedAt;
  pendingSync: PendingSync;
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  template: TableTemplate;
  templateUpdatedAt: number;
  entries: EntriesByDate;
  entriesUpdatedAt: EntriesUpdatedAt;
}

export interface CloudLoadResponse {
  ok: boolean;
  error?: string;
  message?: string;
  username?: string;
  registered?: boolean;
  template?: TableTemplate | null;
  templateUpdatedAt?: number;
  entries?: EntriesByDate | null;
  entriesUpdatedAt?: EntriesUpdatedAt | null;
}

export interface CloudSaveResponse {
  ok: boolean;
  error?: string;
  message?: string;
}
