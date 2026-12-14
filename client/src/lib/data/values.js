/** Parsing of messy statistical tables: Indonesian/English months, locale numbers, missing markers. */
const MONTHS = [
  ['jan', 'january', 'januari'], ['feb', 'february', 'februari', 'pebruari'], ['mar', 'march', 'maret'],
  ['apr', 'april'], ['may', 'mei'], ['jun', 'june', 'juni'], ['jul', 'july', 'juli'],
  ['aug', 'august', 'agu', 'ags', 'agt', 'agustus'], ['sep', 'sept', 'september'],
  ['oct', 'october', 'okt', 'oktober'], ['nov', 'november', 'nop', 'nopember'], ['dec', 'december', 'des', 'desember'],
];
export const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const MISSING = new Set(['', '-', '--', '–', '—', '...', '…', 'na', 'n/a', 'nan', 'null', 'none', 'no data', 'tidak ada data', 'x']);
export const isMissing = (v) => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v)) ||
  (typeof v === 'string' && MISSING.has(v.trim().toLowerCase()));

/** Returns { month: 1-12|null, year: number|null } from names, numbers, dates or ISO strings. */
export function parseMonth(v) {
  const none = { month: null, year: null };
  if (isMissing(v)) return none;
  if (v instanceof Date) return { month: v.getUTCMonth() + 1, year: v.getUTCFullYear() };
  const s = String(v).trim().toLowerCase();
  if (/^\d{1,2}(\.0+)?$/.test(s)) {
    const n = parseInt(s, 10);
    return n >= 1 && n <= 12 ? { month: n, year: null } : none;
  }
  let m = s.match(/^(\d{4})[-/.](\d{1,2})(?:\D|$)/);
  if (m && +m[2] >= 1 && +m[2] <= 12) return { month: +m[2], year: +m[1] };
  m = s.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (m && +m[1] >= 1 && +m[1] <= 12) return { month: +m[1], year: +m[2] };
  const word = s.match(/[a-z]+/g)?.find((w) => MONTHS.some((names) => names.includes(w)));
  if (!word) return none;
  const year = s.match(/\b(19|20)\d{2}\b/)?.[0] ?? (s.match(/[-\s'](\d{2})$/)?.[1] ? `20${s.match(/[-\s'](\d{2})$/)[1]}` : null);
  return { month: MONTHS.findIndex((names) => names.includes(word)) + 1, year: year ? +year : null };
}

/** Decide once per column whether "1.234" is one thousand or one point two. */
export function detectNumberFormat(values) {
  let ambiguous = false;
  for (const v of values) {
    if (typeof v !== 'string') continue;
    const s = v.trim();
    const dot = s.lastIndexOf('.'); const comma = s.lastIndexOf(',');
    if (dot >= 0 && comma >= 0) return { format: comma > dot ? 'eu' : 'us', ambiguous: false };
    if ((s.match(/\./g) ?? []).length > 1) return { format: 'eu', ambiguous: false };
    if ((s.match(/,/g) ?? []).length > 1) return { format: 'us', ambiguous: false };
  }
  for (const v of values) {
    if (typeof v !== 'string') continue;
    const s = v.trim();
    if (/^-?\d+,\d+$/.test(s)) {
      if (!/^-?\d{1,3},\d{3}$/.test(s)) return { format: 'eu', ambiguous: false };
      ambiguous = true;
    }
    if (/^-?\d+\.\d+$/.test(s)) {
      if (!/^-?\d{1,3}\.\d{3}$/.test(s)) return { format: 'us', ambiguous: false };
      ambiguous = true;
    }
  }
  return { format: 'us', ambiguous };
}

export function parseNumber(v, format = 'us') {
  if (isMissing(v)) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).replace(/[\s $%]|USD/gi, '');
  s = format === 'eu' ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? Number(s) : null;
}
