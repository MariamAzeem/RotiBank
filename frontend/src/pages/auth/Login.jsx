import { useState } from 'react';
import { Link } from 'react-router-dom';
import { GoogleLogin } from '@react-oauth/google';
import { authApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Field, PasswordInput } from '../../components/ui';
import GoogleRoleStep from './GoogleRoleStep';

export const GOOGLE_ENABLED = !!import.meta.env.VITE_GOOGLE_CLIENT_ID;

const DEMOS = [
  ['Customer', 'customer@demo.com'],
  ['Community', 'needy@demo.com'],
  ['Applicant', 'applicant@demo.com'],
  ['Bakery', 'bakery@demo.com'],
  ['Kitchen', 'kitchen@demo.com'],
  ['Charity', 'charity@demo.com'],
  ['Pending NGO', 'pending@demo.com'],
  ['Admin', 'admin@rotibank.com'],
];

export default function Login() {
  const { login } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleCred, setGoogleCred] = useState(null);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await authApi.login(form);
      login(res.token, res.user);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onGoogle = async (credentialResponse) => {
    setError('');
    try {
      const res = await authApi.google({ credential: credentialResponse.credential });
      if (res.needsRegistration) setGoogleCred(credentialResponse.credential);
      else login(res.token, res.user);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (googleCred) {
    return <GoogleRoleStep credential={googleCred} onBack={() => setGoogleCred(null)} />;
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card stack" style={{ gap: 20 }}>
        <Link to="/" className="brand" style={{ justifyContent: 'center' }}>
          <span className="brand-mark">🍞</span> Roti Bank
        </Link>
        <form className="card stack" onSubmit={submit}>
          <div>
            <h1>Welcome back</h1>
            <p className="muted mt" style={{ marginTop: 6 }}>Log in to rescue, sell or donate food.</p>
          </div>
          {error && <div className="alert err">{error}</div>}
          <Field label="Email">
            <input className="input" type="email" required value={form.email} onChange={set('email')} autoComplete="email" />
          </Field>
          <Field label="Password">
            <PasswordInput value={form.password} onChange={set('password')} autoComplete="current-password" />
          </Field>
          <button className="btn block" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>

          {GOOGLE_ENABLED && (
            <>
              <div className="divider">or</div>
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <GoogleLogin onSuccess={onGoogle} onError={() => setError('Google sign-in failed')} shape="pill" />
              </div>
            </>
          )}

          <p className="center small muted">
            New here? <Link to="/register">Create an account</Link>
          </p>
        </form>

        <div className="card flat">
          <div className="small muted" style={{ marginBottom: 8 }}>Demo accounts · password <b>Password123!</b></div>
          <div className="demo-chips">
            {DEMOS.map(([label, email]) => (
              <button key={email} type="button" onClick={() => setForm({ email, password: 'Password123!' })}>{label}</button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
