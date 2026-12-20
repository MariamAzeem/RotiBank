import { useState } from 'react';
import { authApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Field } from '../../components/ui';
import { RolePicker } from './Register';

// Shown when POST /auth/google answers { needsRegistration: true }: ask for a role, then call again.
export default function GoogleRoleStep({ credential, onBack }) {
  const { login } = useAuth();
  const [role, setRole] = useState('CUSTOMER');
  const [extra, setExtra] = useState({ phone: '', address: '', city: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = { credential, role };
      Object.entries(extra).forEach(([k, v]) => v && (body[k] = v));
      const res = await authApi.google(body);
      login(res.token, res.user);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <form className="auth-card card stack" onSubmit={submit}>
        <div>
          <h1>One more step</h1>
          <p className="muted" style={{ marginTop: 6 }}>Choose how you will use Roti Bank.</p>
        </div>
        {error && <div className="alert err">{error}</div>}
        <RolePicker role={role} setRole={setRole} />
        {role === 'CHARITY' && (
          <div className="alert info">Charities wait for admin approval before they can see donations.</div>
        )}
        <div className="form-grid two">
          <Field label="Phone"><input className="input" value={extra.phone} onChange={(e) => setExtra({ ...extra, phone: e.target.value })} /></Field>
          <Field label="City"><input className="input" value={extra.city} onChange={(e) => setExtra({ ...extra, city: e.target.value })} /></Field>
        </div>
        <Field label="Address"><input className="input" value={extra.address} onChange={(e) => setExtra({ ...extra, address: e.target.value })} /></Field>
        <button className="btn block" disabled={busy}>{busy ? 'Creating…' : 'Continue'}</button>
        <button type="button" className="btn ghost block" onClick={onBack}>Back</button>
      </form>
    </div>
  );
}
