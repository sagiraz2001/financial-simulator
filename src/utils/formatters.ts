const currencyFormatter = new Intl.NumberFormat('he-IL', {
  maximumFractionDigits: 0,
});

const numberFormatter = new Intl.NumberFormat('he-IL', {
  maximumFractionDigits: 0,
});

const decimalFormatter1 = new Intl.NumberFormat('he-IL', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const decimalFormatter2 = new Intl.NumberFormat('he-IL', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const HEBREW_MONTHS_SHORT = [
  'ינו׳',
  'פבר׳',
  'מרץ',
  'אפר׳',
  'מאי',
  'יוני',
  'יול׳',
  'אוג׳',
  'ספט׳',
  'אוק׳',
  'נוב׳',
  'דצמ׳',
];

export function parseYM(ym: string, fallback = '2027-07'): { year: number; month: number } {
  const safe = /^\d{4}-\d{2}/.test(ym) ? ym.slice(0, 7) : fallback;
  const [yStr, mStr] = safe.split('-');
  const year = Number(yStr);
  const month = Math.min(12, Math.max(1, Number(mStr)));
  return { year, month };
}

export function dateISOToYM(dateISO: string, fallback = '2027-07'): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
    return dateISO.slice(0, 7);
  }
  return fallback;
}

export function formatDateISODotted(dateISO: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return dateISO;
  const [y, m, d] = dateISO.split('-');
  return `${d}.${m}.${y}`;
}

export function signedDaysBetweenISO(fromISO: string, toISO: string): number {
  const a = new Date(`${fromISO}T00:00:00Z`).getTime();
  const b = new Date(`${toISO}T00:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return (b - a) / (1000 * 60 * 60 * 24);
}

export function daysBetweenISO(fromISO: string, toISO: string): number {
  return Math.max(0, signedDaysBetweenISO(fromISO, toISO));
}

export function addDaysISO(dateISO: string, days: number): string {
  const d = new Date(`${dateISO}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateISO;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function minDateISO(a: string, b: string): string {
  return a <= b ? a : b;
}

export function addMonthsYM(ym: string, deltaMonths: number): string {
  const { year, month } = parseYM(ym);
  const total = year * 12 + (month - 1) + Math.round(deltaMonths);
  const newYear = Math.floor(total / 12);
  const newMonth = ((total % 12) + 12) % 12 + 1;
  return `${newYear}-${String(newMonth).padStart(2, '0')}`;
}

export function diffMonthsYM(fromYM: string, toYM: string): number {
  const a = parseYM(fromYM);
  const b = parseYM(toYM);
  return (b.year - a.year) * 12 + (b.month - a.month);
}

export function formatHebrewMonthYear(ym: string, shortYear = true): string {
  const { year, month } = parseYM(ym);
  const monthName = HEBREW_MONTHS_SHORT[month - 1] ?? 'ינו׳';
  const yearLabel = shortYear ? String(year).slice(-2) : String(year);
  return `${monthName} ${yearLabel}`;
}

const LRI = '\u2066';
const PDI = '\u2069';

export function formatILS(value: number, showSign = false): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round(value);
  const absFormatted = currencyFormatter.format(Math.abs(rounded));
  if (rounded < 0) {
    return `${LRI}−${absFormatted} ₪${PDI}`;
  }
  if (showSign && rounded > 0) {
    return `${LRI}+${absFormatted} ₪${PDI}`;
  }
  return `${LRI}${absFormatted} ₪${PDI}`;
}

export function formatCompactILS(value: number, showSign = false): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const sign = value < 0 ? '−' : showSign && value > 0 ? '+' : '';
  if (abs >= 999_500) {
    return `${LRI}${sign}${(abs / 1_000_000).toFixed(2)}M ₪${PDI}`;
  }
  if (abs >= 1_000) {
    return `${LRI}${sign}${Math.round(abs / 1_000)}K ₪${PDI}`;
  }
  return `${LRI}${sign}${Math.round(abs)} ₪${PDI}`;
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return numberFormatter.format(Math.round(value));
}

export function formatPercent(value: number, decimals: 1 | 2 = 1): string {
  if (!Number.isFinite(value)) return '—';
  const f = decimals === 2 ? decimalFormatter2 : decimalFormatter1;
  const sign = value < 0 ? '−' : '';
  return `${LRI}${sign}${f.format(Math.abs(value))}%${PDI}`;
}

export function formatDateISO(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateHebrew(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('he-IL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

/**
 * Deflates a nominal future amount to today's (2026) purchasing power.
 */
export function deflateToToday(
  amount: number,
  elapsedYears: number,
  annualInflationPercent: number,
  enabled: boolean
): number {
  if (!Number.isFinite(amount)) return 0;
  if (!enabled || elapsedYears <= 0 || annualInflationPercent === 0) return amount;
  const safeInf = Math.max(-99.99, annualInflationPercent);
  const base = 1 + safeInf / 100;
  if (base <= 0) return amount;
  const factor = Math.pow(base, elapsedYears);
  return Number.isFinite(factor) && factor > 0 ? amount / factor : amount;
}
