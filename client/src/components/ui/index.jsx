import { useEffect, useId, useRef } from 'react';
import { AlertTriangle, CheckCircle2, Info, LoaderCircle, X, XCircle } from 'lucide-react';

export const cx = (...c) => c.filter(Boolean).join(' ');

const BTN = {
  primary: 'bg-accent text-white hover:bg-accent-2', secondary: 'bg-white text-ink border border-[#b8c4cd] hover:bg-[#eef2f5]',
  ghost: 'text-ink-2 hover:bg-[#e6ebef]', danger: 'bg-white text-loss border border-[#e0aaa5] hover:bg-[#fdf1f0]',
};
export function Button({ variant = 'secondary', size = 'md', icon: Icon, busy, children, className, ...p }) {
  return (
    <button type="button" {...p} disabled={p.disabled || busy}
      className={cx('inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap', size === 'sm' ? 'min-h-8 px-2.5 text-[13px]' : 'min-h-9 px-3.5', BTN[variant], className)}>
      {busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : Icon && <Icon size={16} aria-hidden />}{children}
    </button>
  );
}
export function IconButton({ icon: Icon, label, className, ...p }) {
  return <button type="button" aria-label={label} title={label} {...p} className={cx('inline-flex size-9 shrink-0 items-center justify-center rounded-md text-ink-2 hover:bg-[#e6ebef] disabled:opacity-40', className)}><Icon size={17} aria-hidden /></button>;
}
export function Card({ title, subtitle, actions, children, className, bodyClass = 'p-4', as: As = 'section', ...p }) {
  return (
    <As {...p} className={cx('min-w-0 rounded-lg border border-line bg-white', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-b border-line px-4 py-3">
          <div className="min-w-0"><h2 className="font-semibold leading-snug">{title}</h2>{subtitle && <p className="text-[13px] text-ink-3">{subtitle}</p>}</div>
          {actions && <div className="flex items-center gap-1">{actions}</div>}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </As>
  );
}
export const SampleBadge = () => <span className="rounded bg-[#5b2a86] px-1.5 py-0.5 text-[11px] font-semibold text-white">SAMPLE</span>;

const TAG = { neutral: 'bg-[#e8edf1] text-ink-2', ok: 'bg-[#e1f1e6] text-[#1c6134]', warn: 'bg-[#fbeecf] text-[#75500a]', bad: 'bg-[#fbe3e0] text-[#94251c]', info: 'bg-[#e0ebf5] text-[#1f4f80]' };
export const Tag = ({ tone = 'neutral', children }) => <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium', TAG[tone])}>{children}</span>;

const ALERT = { info: [Info, 'border-[#bcd2e6] bg-[#eff5fa]', '#2f6fb0'], warn: [AlertTriangle, 'border-[#ead39b] bg-[#fdf7e7]', '#96680a'], error: [XCircle, 'border-[#e9bbb6] bg-[#fdf2f1]', '#c8372d'], success: [CheckCircle2, 'border-[#b5d9c0] bg-[#eff8f2]', '#2f8f4e'] };
export function Alert({ tone = 'info', title, children, className }) {
  const [Icon, box, color] = ALERT[tone];
  return (
    <div role={tone === 'error' ? 'alert' : undefined} className={cx('flex gap-2.5 rounded-md border px-3 py-2.5 text-[13px]', box, className)}>
      <Icon size={17} color={color} className="mt-0.5 shrink-0" aria-hidden /><div className="min-w-0 break-words">{title && <p className="font-semibold">{title}</p>}<div className="text-ink-2">{children}</div></div>
    </div>
  );
}
export function Field({ label, hint, error, children, className }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-[13px] font-medium">{label}</label>
      {children(id)}
      {error ? <p className="mt-1 text-xs text-loss">{error}</p> : hint && <p className="mt-1 text-xs text-ink-3">{hint}</p>}
    </div>
  );
}
/** options: [{ value, label }] or strings */
export function Select({ label, hint, error, options, placeholder, className, onChange, value, ...p }) {
  return (
    <Field {...{ label, hint, error, className }}>{(id) => (
      <select id={id} className="control" value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-invalid={Boolean(error)} {...p}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (typeof o === 'object' ? <option key={o.value} value={o.value}>{o.label}</option> : <option key={o} value={o}>{o}</option>))}
      </select>)}
    </Field>
  );
}
export function Input({ label, hint, error, className, onChange, value, ...p }) {
  return <Field {...{ label, hint, error, className }}>{(id) => <input id={id} className="control" value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-invalid={Boolean(error)} {...p} />}</Field>;
}
export function Check({ label, checked, onChange, className, ...p }) {
  return <label className={cx('flex min-h-8 items-center gap-2 text-[13px]', className)}><input type="checkbox" className="size-4 shrink-0" checked={checked} onChange={(e) => onChange(e.target.checked)} {...p} /><span>{label}</span></label>;
}
export const Spinner = ({ label = 'Loading' }) => <div role="status" className="flex items-center justify-center gap-2 p-6 text-ink-3"><LoaderCircle size={18} className="animate-spin" aria-hidden />{label}…</div>;

export function Empty({ icon: Icon, title, children, action, compact }) {
  return (
    <div className={cx('flex flex-col items-center justify-center text-center', compact ? 'gap-1.5 px-4 py-6' : 'gap-2 px-6 py-12')}>
      {Icon && <Icon size={compact ? 22 : 30} className="text-[#8c9ba7]" strokeWidth={1.6} aria-hidden />}
      <p className="font-semibold">{title}</p>{children && <div className="max-w-[46ch] text-[13px] text-ink-3">{children}</div>}{action && <div className="mt-2">{action}</div>}
    </div>
  );
}
export function Modal({ title, onClose, children, wide }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} aria-label={title}
      className={cx('m-auto max-h-[90vh] w-[calc(100vw-2rem)] overflow-auto rounded-lg border border-line bg-white p-0 text-ink shadow-2xl backdrop:bg-[#0c151d]/55', wide ? 'max-w-4xl' : 'max-w-lg')}>
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-white px-5 py-3"><h2 className="truncate text-base font-semibold">{title}</h2><IconButton icon={X} label="Close" onClick={onClose} /></header>
      <div className="p-5">{children}</div>
    </dialog>
  );
}
export function Confirm({ title, children, confirmLabel, onConfirm, onClose }) {
  return <Modal title={title} onClose={onClose}><div className="text-ink-2">{children}</div><div className="mt-5 flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button variant="danger" onClick={onConfirm}>{confirmLabel}</Button></div></Modal>;
}
export const PageHeader = ({ title, children, actions }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[22px] font-semibold leading-tight">{title}</h1>{children && <p className="mt-1 max-w-[75ch] text-ink-2">{children}</p>}</div>{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</div>
);
