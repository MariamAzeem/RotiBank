import { useState } from 'react';
import { authApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Field, StatusBadge } from '../../components/ui';

const COPY = {
  NONE: { em: '🤝', title: 'Community pricing', text: 'Approved community members can buy rescue meals at a very low price (default Rs 50) when food is still unsold.' },
  PENDING: { em: '⏳', title: 'Application under review', text: 'An admin is reviewing your application. You will get a notification when it is decided.' },
  APPROVED: { em: '✅', title: 'You are approved', text: 'Rescue items now appear in your food feed. Limits: 3 items per order and 2 open orders at a time.' },
  REJECTED: { em: '😔', title: 'Application not approved', text: 'You can apply again with more detail below.' },
};

export default function CommunityApply() {
  const { user, refresh } = useAuth();
  const status = user.communityStatus || 'NONE';
  const [form, setForm] = useState({ reason: '', reference: '', note: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const copy = COPY[status] || COPY.NONE;
  const canApply = status === 'NONE' || status === 'REJECTED';
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = { reason: form.reason };
      if (form.reference) body.reference = form.reference;
      if (form.note) body.note = form.note;
      await authApi.communityApply(body);
      setDone(true);
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page" style={{ maxWidth: 620 }}>
      <div className="card stack center" style={{ gap: 12 }}>
        <div style={{ fontSize: '3rem' }}>{copy.em}</div>
        <div><StatusBadge status={status} label={`Status: ${status.toLowerCase()}`} /></div>
        <h1>{copy.title}</h1>
        <p className="muted">{copy.text}</p>
        {status === 'REJECTED' && user.communityReason && <div className="alert err">Reason: {user.communityReason}</div>}
        {done && <div className="alert ok">Application sent. We will notify you.</div>}
      </div>

      {canApply && !done && (
        <form className="card stack mt" onSubmit={submit}>
          <h2>Apply for community pricing</h2>
          {error && <div className="alert err">{error}</div>}
          <Field label="Why do you need community pricing?">
            <textarea className="input" required value={form.reason} onChange={set('reason')} placeholder="Tell us briefly about your situation" />
          </Field>
          <Field label="Reference (optional)" hint="A name or organisation who can vouch, e.g. a mosque, NGO or employer">
            <input className="input" value={form.reference} onChange={set('reference')} />
          </Field>
          <Field label="Anything else? (optional)">
            <input className="input" value={form.note} onChange={set('note')} />
          </Field>
          <button className="btn block" disabled={busy}>{busy ? 'Sending…' : 'Submit application'}</button>
        </form>
      )}
    </div>
  );
}
