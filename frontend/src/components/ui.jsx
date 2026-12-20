import { useEffect, useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { timeLeft } from '../utils';

export function Spinner({ full }) {
  return <div className={`spinner${full ? ' full' : ''}`} role="status" aria-label="Loading" />;
}

export function EmptyState({ emoji = '🍞', title, text, action }) {
  return (
    <div className="empty">
      <div className="em">{emoji}</div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action && <div className="mt">{action}</div>}
    </div>
  );
}

const STATUS_STYLE = {
  ACTIVE: 'ok', PLACED: 'orange', CLAIMED: 'orange', PICKED_UP: 'ok', APPROVED: 'ok',
  SOLD_OUT: 'grey', CLOSED: 'grey', EXPIRED: 'bad', CANCELLED: 'bad', REJECTED: 'bad',
  PENDING: 'orange', NONE: 'grey', DISCOUNT: '', RESCUE: 'orange', DONATION: 'ok',
};
export function StatusBadge({ status, label }) {
  if (!status) return null;
  const text = label || status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  return <span className={`badge ${STATUS_STYLE[status] ?? ''}`}>{text}</span>;
}

export function Countdown({ to, prefix = '' }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);
  const text = timeLeft(to);
  return <span>{prefix}{text}</span>;
}

export function CodeDisplay({ code, label = 'Pickup code', small }) {
  return (
    <div className={`code-box${small ? ' sm' : ''}`}>
      <div className="lbl">{label}</div>
      <div className="digits">{code}</div>
    </div>
  );
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        <div className="row between mb">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <div className="field">
      {label && <label>{label}</label>}
      {children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function Kpi({ icon: Icon, value, label, tone = '' }) {
  return (
    <div className={`kpi ${tone}`}>
      <div className="kpi-ico">{Icon && <Icon size={18} />}</div>
      <b>{value}</b>
      <span>{label}</span>
    </div>
  );
}

// Password field with a show/hide eye button.
export function PasswordInput({ value, onChange, autoComplete, required = true, minLength }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw-wrap">
      <input className="input" type={show ? 'text' : 'password'} value={value} onChange={onChange}
        autoComplete={autoComplete} required={required} minLength={minLength} />
      <button type="button" className="pw-toggle" onClick={() => setShow((v) => !v)}
        aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}
