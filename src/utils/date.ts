const BULAN_PENDEK = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const BULAN_PANJANG = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const HARI_PANJANG = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export const HARI_PENDEK = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getTodayDateStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function parseDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatDateStr(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function shiftDateStr(dateStr: string, deltaDays: number): string {
  const dt = parseDateStr(dateStr);
  dt.setDate(dt.getDate() + deltaDays);
  return formatDateStr(dt);
}

/** Format ringkas: "10 Des 2026" */
export function formatDisplayDateShort(dateStr: string): string {
  const dt = parseDateStr(dateStr);
  return `${dt.getDate()} ${BULAN_PENDEK[dt.getMonth()]} ${dt.getFullYear()}`;
}

/** Format lengkap: "Kamis, 10 Desember 2026" */
export function formatDisplayDateLong(dateStr: string): string {
  const dt = parseDateStr(dateStr);
  return `${HARI_PANJANG[dt.getDay()]}, ${dt.getDate()} ${BULAN_PANJANG[dt.getMonth()]} ${dt.getFullYear()}`;
}

export function formatMonthYear(year: number, monthIndex: number): string {
  return `${BULAN_PANJANG[monthIndex]} ${year}`;
}

export interface CalendarCell {
  dateStr: string;
  day: number;
  inCurrentMonth: boolean;
}

export function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const startDayOfWeek = firstOfMonth.getDay(); // 0 = Minggu
  const startDate = new Date(year, monthIndex, 1 - startDayOfWeek);

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
    cells.push({
      dateStr: formatDateStr(dt),
      day: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthIndex,
    });
  }
  return cells;
}
