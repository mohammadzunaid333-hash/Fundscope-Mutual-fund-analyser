export function formatPct(val: number | null | undefined, digits = 2, showSign = false): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  const pct = val * 100;
  const sign = showSign && pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(digits)}%`;
}

export function formatRatio(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return val.toFixed(digits);
}

export function formatInr(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return `₹${val.toLocaleString('en-IN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export function formatInrCompact(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  if (val >= 1e7) return `₹${(val / 1e7).toFixed(2)} Cr`;
  if (val >= 1e5) return `₹${(val / 1e5).toFixed(2)} L`;
  return `₹${Math.round(val).toLocaleString('en-IN')}`;
}

export function returnToneClass(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'text-slate-400';
  if (val > 0) return 'text-emerald-400';
  if (val < 0) return 'text-rose-400';
  return 'text-slate-300';
}

export function riskToneClass(riskLevel: string | null | undefined): string {
  switch (riskLevel) {
    case 'Low':
      return 'text-emerald-400';
    case 'Low to Moderate':
      return 'text-teal-400';
    case 'Moderate':
      return 'text-sky-400';
    case 'High':
      return 'text-amber-400';
    case 'Very High':
      return 'text-rose-400';
    default:
      return 'text-slate-400';
  }
}

export function shortSchemeName(name: string, maxLen = 46): string {
  if (!name) return '';
  const cleaned = name
    .replace(/\s*-\s*Direct Plan\s*-\s*Growth(\s*Option)?/gi, ' (Direct)')
    .replace(/\s*-\s*Direct\s*-\s*Growth/gi, ' (Direct)');
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1)}…`;
}
