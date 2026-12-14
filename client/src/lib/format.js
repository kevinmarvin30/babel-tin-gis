const nf = (d) => new Intl.NumberFormat('en-US', { maximumFractionDigits: d, signDisplay: 'negative' });
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const fmt = (v, d = 0) => (isNum(v) ? nf(d).format(v) : 'No data');
export const fmtAuto = (v) => (!isNum(v) ? 'No data' : v !== 0 && Math.abs(v) < 0.001 ? v.toExponential(2) : nf(Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 10 ? 2 : 4).format(v));
export const fmtCompact = (v) => (isNum(v) ? new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v) : '');
export const fmtBytes = (b) => (!isNum(b) ? '—' : b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : b > 1e3 ? `${(b / 1e3).toFixed(0)} KB` : `${b} B`);
export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'export';
