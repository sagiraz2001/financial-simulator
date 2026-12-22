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

export function formatILS(value: number, showSign = false): string {
  const rounded = Math.round(value);
  const absFormatted = currencyFormatter.format(Math.abs(rounded));
  if (rounded < 0) {
    return `-${absFormatted} ₪`;
  }
  if (showSign && rounded > 0) {
    return `+${absFormatted} ₪`;
  }
  return `${absFormatted} ₪`;
}

export function formatCompactILS(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(2)}M ₪`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)}K ₪`;
  }
  return `${sign}${Math.round(abs)} ₪`;
}

export function formatNumber(value: number): string {
  return numberFormatter.format(Math.round(value));
}

export function formatPercent(value: number, decimals: 1 | 2 = 1): string {
  if (!Number.isFinite(value)) return '—';
  const f = decimals === 2 ? decimalFormatter2 : decimalFormatter1;
  return `${f.format(value)}%`;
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
