import type { DailyEntryMap, TableTemplate } from '../types';
import { makeCellKey } from './storage';

export interface CellStylePreset {
  id: string;
  label: string;
  bgClass: string;
  swatchClass: string;
  pdfRgb: [number, number, number] | null;
}

export const CELL_COLOR_PREFIX = '__bg__';

export const CELL_COLORS: CellStylePreset[] = [
  {
    id: '',
    label: 'Bening',
    bgClass: '',
    swatchClass: 'bg-white border-slate-300 dark:bg-slate-800 dark:border-slate-600',
    pdfRgb: null,
  },
  {
    id: 'yellow',
    label: 'Kuning',
    bgClass: 'bg-amber-100/90 dark:bg-amber-900/45',
    swatchClass: 'bg-amber-200 border-amber-400 dark:bg-amber-600 dark:border-amber-400',
    pdfRgb: [254, 243, 199],
  },
  {
    id: 'green',
    label: 'Hijau',
    bgClass: 'bg-emerald-100/90 dark:bg-emerald-900/45',
    swatchClass: 'bg-emerald-200 border-emerald-400 dark:bg-emerald-600 dark:border-emerald-400',
    pdfRgb: [209, 250, 229],
  },
  {
    id: 'blue',
    label: 'Biru',
    bgClass: 'bg-sky-100/90 dark:bg-sky-900/45',
    swatchClass: 'bg-sky-200 border-sky-400 dark:bg-sky-600 dark:border-sky-400',
    pdfRgb: [224, 242, 254],
  },
  {
    id: 'red',
    label: 'Merah',
    bgClass: 'bg-rose-100/90 dark:bg-rose-900/45',
    swatchClass: 'bg-rose-200 border-rose-400 dark:bg-rose-600 dark:border-rose-400',
    pdfRgb: [255, 228, 230],
  },
  {
    id: 'purple',
    label: 'Ungu',
    bgClass: 'bg-violet-100/90 dark:bg-violet-900/45',
    swatchClass: 'bg-violet-200 border-violet-400 dark:bg-violet-600 dark:border-violet-400',
    pdfRgb: [237, 233, 254],
  },
  {
    id: 'orange',
    label: 'Oranye',
    bgClass: 'bg-orange-100/90 dark:bg-orange-900/45',
    swatchClass: 'bg-orange-200 border-orange-400 dark:bg-orange-600 dark:border-orange-400',
    pdfRgb: [255, 237, 213],
  },
  {
    id: 'gray',
    label: 'Abu-abu',
    bgClass: 'bg-slate-200/80 dark:bg-slate-700/60',
    swatchClass: 'bg-slate-300 border-slate-400 dark:bg-slate-500 dark:border-slate-400',
    pdfRgb: [226, 232, 240],
  },
];

const COLOR_MAP = new Map<string, CellStylePreset>(CELL_COLORS.map((c) => [c.id, c]));

export function makeCellColorKey(rowId: string, colId: string): string {
  return `${CELL_COLOR_PREFIX}${makeCellKey(rowId, colId)}`;
}

export function isCellColorKey(key: string): boolean {
  return key.startsWith(CELL_COLOR_PREFIX);
}

export function getCellColorPreset(colorId?: string): CellStylePreset {
  if (!colorId) return CELL_COLORS[0];
  return COLOR_MAP.get(colorId) ?? CELL_COLORS[0];
}

/** Konversi indeks kolom (0 -> A, 1 -> B, 25 -> Z, 26 -> AA) */
export function colIndexToLetter(index: number): string {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

/** Konversi huruf kolom (A -> 0, B -> 1, AA -> 26) */
export function colLetterToIndex(letters: string): number {
  let result = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    result = result * 26 + (upper.charCodeAt(i) - 64);
  }
  return result - 1;
}

export function formatCellRef(colIndex: number, rowIndex: number): string {
  return `${colIndexToLetter(colIndex)}${rowIndex + 1}`;
}

export function isFormulaText(raw: string): boolean {
  return raw.trimStart().startsWith('=');
}

/**
 * Parse angka fleksibel (mendukung angka standar 1250.5, format Rp 15.000,
 * format ribuan Indonesia 1.250.000,50, dan persen 10%).
 */
export function parseLooseNumber(input: string): number | null {
  let s = input.trim();
  if (!s) return null;

  let isPercent = false;
  if (s.endsWith('%')) {
    isPercent = true;
    s = s.slice(0, -1).trim();
  }

  // Hapus awalan Rp / spasi
  s = s.replace(/^rp\.?\s*/i, '').replace(/\s+/g, '');
  if (!s) return null;

  // Format Indonesia: 1.250.000,50 atau 15.000
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d+,\d+$/.test(s)) {
    // Desimal koma: 12,5
    s = s.replace(',', '.');
  } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    // Format US ribuan: 1,250,000.50
    s = s.replace(/,/g, '');
  }

  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const num = Number(s);
  if (!Number.isFinite(num)) return null;
  return isPercent ? num / 100 : num;
}

export function formatFormulaNumber(value: number): string {
  if (!Number.isFinite(value)) return '#ERROR!';
  const rounded = Math.abs(value - Math.round(value)) < 1e-10 ? Math.round(value) : Number(value.toFixed(6));
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 4,
  }).format(rounded);
}

// --- Parser & Evaluator Rumus Tanpa eval() ---

type FormulaValue = number | string | boolean;

type Token =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'ref'; col: number; row: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'sep' }
  | { type: 'colon' };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // String literal "..."
    if (ch === '"') {
      let str = '';
      i++;
      while (i < expr.length) {
        if (expr[i] === '"' && expr[i + 1] === '"') {
          str += '"';
          i += 2;
        } else if (expr[i] === '"') {
          i++;
          break;
        } else {
          str += expr[i++];
        }
      }
      tokens.push({ type: 'string', value: str });
      continue;
    }

    // Angka (termasuk desimal titik)
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(expr[i + 1] || ''))) {
      let numStr = '';
      while (i < expr.length && /[\d.]/.test(expr[i])) {
        numStr += expr[i++];
      }
      let num = Number(numStr);
      if (Number.isNaN(num)) throw new Error('#ERROR!');
      if (expr[i] === '%') {
        num = num / 100;
        i++;
      }
      tokens.push({ type: 'number', value: num });
      continue;
    }

    // Referensi sel (misal A1, $B$2) atau nama fungsi (SUM, AVERAGE, IF)
    if (/[A-Za-z$]/.test(ch)) {
      let word = '';
      while (i < expr.length && /[A-Za-z0-9_$]/.test(expr[i])) {
        word += expr[i++];
      }
      const refMatch = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(word);
      if (refMatch) {
        const col = colLetterToIndex(refMatch[1]);
        const row = Number(refMatch[2]) - 1;
        if (row < 0) throw new Error('#REF!');
        tokens.push({ type: 'ref', col, row });
      } else {
        tokens.push({ type: 'ident', value: word.toUpperCase() });
      }
      continue;
    }

    // Operator 2 karakter
    const two = expr.slice(i, i + 2);
    if (two === '>=' || two === '<=' || two === '<>' || two === '!=') {
      tokens.push({ type: 'op', value: two === '!=' ? '<>' : two });
      i += 2;
      continue;
    }

    if ('+-*/^=<>'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',' || ch === ';') {
      tokens.push({ type: 'sep' });
      i++;
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'colon' });
      i++;
      continue;
    }

    throw new Error('#ERROR!');
  }

  return tokens;
}

type ArgValue = FormulaValue | FormulaValue[];

function toNumber(v: FormulaValue): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const trimmed = v.trim();
  if (!trimmed) return 0;
  const parsed = parseLooseNumber(trimmed);
  if (parsed === null) throw new Error('#VALUE!');
  return parsed;
}

function flattenArgs(args: ArgValue[]): FormulaValue[] {
  const out: FormulaValue[] = [];
  for (const a of args) {
    if (Array.isArray(a)) {
      out.push(...a);
    } else {
      out.push(a);
    }
  }
  return out;
}

function collectNumericValues(args: ArgValue[]): number[] {
  const nums: number[] = [];
  for (const item of flattenArgs(args)) {
    if (typeof item === 'number' && Number.isFinite(item)) {
      nums.push(item);
    } else if (typeof item === 'string' && item.trim() !== '') {
      const parsed = parseLooseNumber(item);
      if (parsed !== null) nums.push(parsed);
    }
  }
  return nums;
}

function runFunction(name: string, args: ArgValue[]): FormulaValue {
  switch (name) {
    case 'SUM':
    case 'JUMLAH': {
      const nums = collectNumericValues(args);
      return nums.reduce((acc, n) => acc + n, 0);
    }
    case 'AVERAGE':
    case 'AVG':
    case 'RATA': {
      const nums = collectNumericValues(args);
      if (nums.length === 0) return 0;
      return nums.reduce((acc, n) => acc + n, 0) / nums.length;
    }
    case 'MIN': {
      const nums = collectNumericValues(args);
      return nums.length === 0 ? 0 : Math.min(...nums);
    }
    case 'MAX': {
      const nums = collectNumericValues(args);
      return nums.length === 0 ? 0 : Math.max(...nums);
    }
    case 'COUNT': {
      return collectNumericValues(args).length;
    }
    case 'COUNTA': {
      return flattenArgs(args).filter((v) =>
        typeof v === 'string' ? v.trim().length > 0 : true
      ).length;
    }
    case 'ABS': {
      const first = flattenArgs(args)[0] ?? 0;
      return Math.abs(toNumber(first));
    }
    case 'ROUND': {
      const flat = flattenArgs(args);
      const val = toNumber(flat[0] ?? 0);
      const digits = flat.length > 1 ? Math.trunc(toNumber(flat[1])) : 0;
      const factor = Math.pow(10, digits);
      return Math.round(val * factor) / factor;
    }
    case 'IF': {
      if (args.length < 2) throw new Error('#ERROR!');
      const condRaw = Array.isArray(args[0]) ? args[0][0] ?? false : args[0];
      const cond =
        typeof condRaw === 'boolean'
          ? condRaw
          : typeof condRaw === 'number'
            ? condRaw !== 0
            : condRaw.trim().length > 0 && condRaw.trim().toLowerCase() !== 'false';
      const trueBranch = Array.isArray(args[1]) ? args[1][0] ?? '' : args[1];
      const falseBranch =
        args.length >= 3 ? (Array.isArray(args[2]) ? args[2][0] ?? '' : args[2]) : '';
      return cond ? trueBranch : falseBranch;
    }
    default:
      throw new Error('#NAME?');
  }
}

export interface EvaluatedCell {
  raw: string;
  display: string;
  numericValue: number | null;
  isFormula: boolean;
  isError: boolean;
}

export function evaluateTableFormulas(
  template: TableTemplate,
  entry: DailyEntryMap
): Map<string, EvaluatedCell> {
  const results = new Map<string, EvaluatedCell>();
  const rawValueCache = new Map<string, FormulaValue>();
  const visiting = new Set<string>();

  const getCellCoordsKey = (rowIdx: number, colIdx: number): string | null => {
    const row = template.rows[rowIdx];
    const col = template.columns[colIdx];
    if (!row || !col) return null;
    return makeCellKey(row.id, col.id);
  };

  const resolveCellValue = (rowIdx: number, colIdx: number): FormulaValue => {
    const cellKey = getCellCoordsKey(rowIdx, colIdx);
    if (!cellKey) throw new Error('#REF!');

    if (rawValueCache.has(cellKey)) {
      return rawValueCache.get(cellKey)!;
    }
    if (visiting.has(cellKey)) {
      throw new Error('#CIRC!');
    }

    const raw = entry[cellKey] ?? '';
    if (!isFormulaText(raw)) {
      const num = parseLooseNumber(raw);
      const val: FormulaValue = num !== null ? num : raw;
      rawValueCache.set(cellKey, val);
      return val;
    }

    visiting.add(cellKey);
    try {
      let expr = raw.trimStart().slice(1).trim();
      // Otomatis lengkapi tanda kurung tutup yang tertinggal saat mengetik cepat di HP
      if (expr) {
        let openCount = 0;
        let inQuotes = false;
        for (let i = 0; i < expr.length; i++) {
          if (expr[i] === '"') inQuotes = !inQuotes;
          else if (!inQuotes && expr[i] === '(') openCount++;
          else if (!inQuotes && expr[i] === ')') openCount--;
        }
        if (openCount > 0) {
          expr = expr + ')'.repeat(openCount);
        }
      }
      const val = expr ? evalExpression(expr, resolveCellValue) : '';
      rawValueCache.set(cellKey, val);
      return val;
    } finally {
      visiting.delete(cellKey);
    }
  };

  for (let r = 0; r < template.rows.length; r++) {
    for (let c = 0; c < template.columns.length; c++) {
      const cellKey = makeCellKey(template.rows[r].id, template.columns[c].id);
      const raw = entry[cellKey] ?? '';
      const formula = isFormulaText(raw);

      if (!formula) {
        results.set(cellKey, {
          raw,
          display: raw,
          numericValue: parseLooseNumber(raw),
          isFormula: false,
          isError: false,
        });
        continue;
      }

      try {
        const val = resolveCellValue(r, c);
        if (typeof val === 'number') {
          results.set(cellKey, {
            raw,
            display: formatFormulaNumber(val),
            numericValue: val,
            isFormula: true,
            isError: false,
          });
        } else if (typeof val === 'boolean') {
          results.set(cellKey, {
            raw,
            display: val ? 'BENAR' : 'SALAH',
            numericValue: null,
            isFormula: true,
            isError: false,
          });
        } else {
          results.set(cellKey, {
            raw,
            display: val,
            numericValue: parseLooseNumber(val),
            isFormula: true,
            isError: false,
          });
        }
      } catch (err) {
        const code = err instanceof Error && err.message.startsWith('#') ? err.message : '#ERROR!';
        results.set(cellKey, {
          raw,
          display: code,
          numericValue: null,
          isFormula: true,
          isError: true,
        });
      }
    }
  }

  return results;
}

function evalExpression(
  expr: string,
  resolveCell: (rowIdx: number, colIdx: number) => FormulaValue
): FormulaValue {
  const tokens = tokenize(expr);
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => tokens[pos++];

  const parseComparison = (): FormulaValue => {
    let left = parseAddSub();
    while (
      peek()?.type === 'op' &&
      ['=', '<>', '<', '>', '<=', '>='].includes((peek() as { type: 'op'; value: string }).value)
    ) {
      const op = (consume() as { type: 'op'; value: string }).value;
      const right = parseAddSub();

      const bothNumeric =
        (typeof left === 'number' || (typeof left === 'string' && parseLooseNumber(left) !== null)) &&
        (typeof right === 'number' || (typeof right === 'string' && parseLooseNumber(right) !== null));

      if (bothNumeric) {
        const l = toNumber(left);
        const r = toNumber(right);
        if (op === '=') left = l === r;
        else if (op === '<>') left = l !== r;
        else if (op === '<') left = l < r;
        else if (op === '>') left = l > r;
        else if (op === '<=') left = l <= r;
        else left = l >= r;
      } else {
        const l = String(left).toLowerCase();
        const r = String(right).toLowerCase();
        if (op === '=') left = l === r;
        else if (op === '<>') left = l !== r;
        else if (op === '<') left = l < r;
        else if (op === '>') left = l > r;
        else if (op === '<=') left = l <= r;
        else left = l >= r;
      }
    }
    return left;
  };

  const parseAddSub = (): FormulaValue => {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && ((peek() as { value: string }).value === '+' || (peek() as { value: string }).value === '-')) {
      const op = (consume() as { type: 'op'; value: string }).value;
      const right = parseMulDiv();
      left = op === '+' ? toNumber(left) + toNumber(right) : toNumber(left) - toNumber(right);
    }
    return left;
  };

  const parseMulDiv = (): FormulaValue => {
    let left = parsePower();
    while (peek()?.type === 'op' && ((peek() as { value: string }).value === '*' || (peek() as { value: string }).value === '/')) {
      const op = (consume() as { type: 'op'; value: string }).value;
      const right = parsePower();
      if (op === '*') {
        left = toNumber(left) * toNumber(right);
      } else {
        const denom = toNumber(right);
        if (denom === 0) throw new Error('#DIV/0!');
        left = toNumber(left) / denom;
      }
    }
    return left;
  };

  const parsePower = (): FormulaValue => {
    const base = parseUnary();
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(toNumber(base), toNumber(exp));
    }
    return base;
  };

  const parseUnary = (): FormulaValue => {
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
      consume();
      return -toNumber(parseUnary());
    }
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
      consume();
      return toNumber(parseUnary());
    }
    return parsePrimary();
  };

  const parseArg = (): ArgValue => {
    // Cek rentang sel: A1:B5
    const t0 = tokens[pos];
    const t1 = tokens[pos + 1];
    const t2 = tokens[pos + 2];
    if (t0?.type === 'ref' && t1?.type === 'colon' && t2?.type === 'ref') {
      pos += 3;
      const rStart = Math.min(t0.row, t2.row);
      const rEnd = Math.max(t0.row, t2.row);
      const cStart = Math.min(t0.col, t2.col);
      const cEnd = Math.max(t0.col, t2.col);
      const values: FormulaValue[] = [];
      for (let r = rStart; r <= rEnd; r++) {
        for (let c = cStart; c <= cEnd; c++) {
          values.push(resolveCell(r, c));
        }
      }
      return values;
    }
    return parseComparison();
  };

  const parsePrimary = (): FormulaValue => {
    const tok = peek();
    if (!tok) throw new Error('#ERROR!');

    if (tok.type === 'number') {
      consume();
      return tok.value;
    }

    if (tok.type === 'string') {
      consume();
      return tok.value;
    }

    if (tok.type === 'ref') {
      consume();
      return resolveCell(tok.row, tok.col);
    }

    if (tok.type === 'ident') {
      consume();
      if (tok.value === 'TRUE' || tok.value === 'BENAR') return true;
      if (tok.value === 'FALSE' || tok.value === 'SALAH') return false;

      if (peek()?.type !== 'lparen') {
        throw new Error('#NAME?');
      }
      consume(); // '('
      const args: ArgValue[] = [];
      if (peek()?.type !== 'rparen') {
        args.push(parseArg());
        while (peek()?.type === 'sep') {
          consume();
          args.push(parseArg());
        }
      }
      if (peek()?.type !== 'rparen') throw new Error('#ERROR!');
      consume(); // ')'
      return runFunction(tok.value, args);
    }

    if (tok.type === 'lparen') {
      consume();
      const val = parseComparison();
      if (peek()?.type !== 'rparen') throw new Error('#ERROR!');
      consume();
      return val;
    }

    throw new Error('#ERROR!');
  };

  const result = parseComparison();
  if (pos < tokens.length) {
    throw new Error('#ERROR!');
  }
  return result;
}
