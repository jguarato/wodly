import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { Check, X } from 'lucide-react';
import type { WodTag } from '../types';

/* -------------------------------------------------------------------------- */
/*                                  Segmented                                 */
/* -------------------------------------------------------------------------- */

export interface SegOption<T extends string> {
  value: T;
  label: ReactNode;
  hint?: string;
  icon?: ReactNode;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
}: {
  options: SegOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={`segmented ${className}`} role="group" aria-label={ariaLabel}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={`seg-btn ${value === opt.value ? 'is-active' : ''}`}
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
        >
          <span className="seg-label">
            {opt.icon}
            {opt.label}
          </span>
          {opt.hint && <small>{opt.hint}</small>}
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   Toggle                                   */
/* -------------------------------------------------------------------------- */

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={typeof label === 'string' ? label : undefined}
      disabled={disabled}
      className={`toggle-row ${checked ? 'is-on' : ''} ${disabled ? 'is-disabled' : ''}`}
      onClick={() => !disabled && onChange(!checked)}
    >
      <span className="toggle-copy">
        <span className="toggle-label">{label}</span>
        {description && <span className="toggle-desc">{description}</span>}
      </span>
      <span className="toggle-track" aria-hidden="true">
        <span className="toggle-thumb" />
      </span>
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/*                                    Sheet                                   */
/* -------------------------------------------------------------------------- */

export function Sheet({
  open,
  onClose,
  title,
  eyebrow,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  eyebrow?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()} role="presentation">
      <section className={`sheet sheet-${size}`} role="dialog" aria-modal="true">
        <header className="sheet-head">
          <div>
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            <h2 className="sheet-title">{title}</h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
            <X size={20} />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </section>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Excluir',
  cancelLabel = 'Cancelar',
  danger = true,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet open={open} onClose={onCancel} title={title} size="sm">
      <div className="confirm-body">{message}</div>
      <div className="confirm-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Sheet>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 HoldButton                                 */
/* -------------------------------------------------------------------------- */

export function HoldButton({
  label,
  onComplete,
  icon,
  durationMs = 1200,
  disabled = false,
  variant = 'primary',
  className = '',
  hint,
}: {
  label: string;
  onComplete: () => void;
  icon?: ReactNode;
  durationMs?: number;
  disabled?: boolean;
  variant?: 'primary' | 'danger' | 'outline';
  className?: string;
  hint?: string;
}) {
  const [progress, setProgress] = useState(0);
  const raf = useRef<number | null>(null);
  const startAt = useRef(0);
  const holding = useRef(false);
  const done = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const stop = () => {
    if (!holding.current) return;
    holding.current = false;
    if (raf.current != null) cancelAnimationFrame(raf.current);
    raf.current = null;
    setProgress(0);
  };

  const start = () => {
    if (disabled || holding.current || done.current) return;
    holding.current = true;
    startAt.current = performance.now();
    const tick = (t: number) => {
      if (!holding.current) return;
      const next = Math.min(1, (t - startAt.current) / durationMs);
      setProgress(next);
      if (next >= 1) {
        holding.current = false;
        done.current = true;
        raf.current = null;
        setProgress(0);
        onCompleteRef.current();
        return;
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    return () => {
      if (raf.current != null) cancelAnimationFrame(raf.current);
    };
  }, []);

  useEffect(() => {
    if (!disabled) done.current = false;
  }, [disabled, label]);

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // alguns navegadores não suportam captura; ok
    }
    start();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (!e.repeat) start();
  };

  const onKeyUp = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      stop();
    }
  };

  const style = { '--hold': progress } as CSSProperties;
  return (
    <div className={`hold-wrap ${className}`}>
      <button
        type="button"
        className={`hold-btn hold-${variant} ${progress > 0 ? 'is-holding' : ''}`}
        style={style}
        disabled={disabled}
        onPointerDown={onPointerDown}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={stop}
        onContextMenu={(e) => e.preventDefault()}
        aria-label={`${label}. Pressione e segure por ${Math.round(durationMs / 1000)} segundos.`}
      >
        <span className="hold-fill" aria-hidden="true" />
        <span className="hold-content">
          {icon}
          <span>{progress > 0 ? `Segure… ${Math.round(progress * 100)}%` : label}</span>
        </span>
      </button>
      {hint && <span className="hold-hint">{hint}</span>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                  Badges                                    */
/* -------------------------------------------------------------------------- */

export function TagBadge({ tag, size = 'md' }: { tag: WodTag; size?: 'sm' | 'md' }) {
  const cls = tag === 'RX' ? 'tag-rx' : tag === 'Scaled' ? 'tag-scaled' : 'tag-foundations';
  return <span className={`tag-badge ${cls} tag-${size}`}>{tag}</span>;
}

export function CountStepper({
  value,
  onChange,
  min = 0,
  max = 999,
  step = 1,
  label,
  suffix,
  format,
}: {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  suffix?: string;
  format?: (value: number) => string;
}) {
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="stepper-btn" onClick={() => onChange(clamp(value - step))} disabled={value <= min} aria-label="Diminuir">
        −
      </button>
      <span className="stepper-value">
        {format ? format(value) : value}
        {suffix && <small>{suffix}</small>}
      </span>
      <button type="button" className="stepper-btn" onClick={() => onChange(clamp(value + step))} disabled={value >= max} aria-label="Aumentar">
        +
      </button>
    </div>
  );
}

export function InlineCheck({ show, children }: { show: boolean; children: ReactNode }) {
  if (!show) return null;
  return (
    <span className="inline-check">
      <Check size={14} /> {children}
    </span>
  );
}
