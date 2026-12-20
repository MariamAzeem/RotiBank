import { useState } from 'react';
import { Link } from 'react-router-dom';
import { GoogleLogin } from '@react-oauth/google';
import { authApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Field, PasswordInput } from '../../components/ui';
import GoogleRoleStep from './GoogleRoleStep';

const GOOGLE_ENABLED = !!import.meta.env.VITE_GOOGLE_CLIENT_ID;

const ROLES = [
  { id: 'CUSTOMER', label: 'Customer', em: '🛍️' },
  { id: 'BUSINESS', label: 'Business', em: '🏪' },
  { id: 'CHARITY', label: 'Charity', em: '🤲' },
];

export function RolePicker({ role, setRole }) {
  return (
    <div className="role-pick">
      {ROLES.map((r) => (
        <button type="button" key={r.id} className={role === r.id ? 'active' : ''} onClick={() => setRole(r.id)}>
          <span className="em">{r.em}</span>{r.label}
        </button>
      ))}
    </div>
  );
}

export default function Register() {
  const { login } = useAuth();
  const [role, setRole] = useState('CUSTOMER');
  const [f, setF] = useState({
    name: '', email: '', password: '', phone: '', city: '',
    organizationName: '', address: '', latitude: '', longitude: '',
    registrationNumber: '', documentUrl: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleCred, setGoogleCred] = useState(null);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const useLocation = () => {
    navigator.geolocation?.getCurrentPosition(
      (p) => setF((cur) => ({ ...cur, latitude: p.coords.latitude.toFixed(6), longitude: p.coords.longitude.toFixed(6) })),
      () => setError('Could not get your location. You can skip it.')
    );
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = { name: f.name, email: f.email, password: f.password, role };
      if (f.phone) body.phone = f.phone;
      if (f.city) body.city = f.city;
      if (role === 'BUSINESS') {
        body.organizationName = f.organizationName;
        body.address = f.address;
        if (f.latitude) body.latitude = Number(f.latitude);
        if (f.longitude) body.longitude = Number(f.longitude);
      }
      if (role === 'CHARITY') {
        body.organizationName = f.organizationName;
        body.registrationNumber = f.registrationNumber;
        if (f.documentUrl) body.documentUrl = f.documentUrl;
      }
      const res = await authApi.register(body);
      login(res.token, res.user);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onGoogle = async (cr) => {
    setError('');
    try {
      const res = await authApi.google({ credential: cr.credential });
      if (res.needsRegistration) setGoogleCred(cr.credential);
      else login(res.token, res.user);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (googleCred) return <GoogleRoleStep credential={googleCred} onBack={() => setGoogleCred(null)} />;

  return (
    <div className="auth-wrap">
      <div className="auth-card stack" style={{ gap: 20 }}>
        <Link to="/" className="brand" style={{ justifyContent: 'center' }}>
          <span className="brand-mark">🍞</span> Roti Bank
        </Link>
        <form className="card stack" onSubmit={submit}>
          <div>
            <h1>Create account</h1>
            <p className="muted" style={{ marginTop: 6 }}>Pick your role to get started.</p>
          </div>
          <RolePicker role={role} setRole={setRole} />
          {role === 'CHARITY' && <div className="alert info">Charities are verified by an admin before they can claim donations.</div>}
          {error && <div className="alert err">{error}</div>}

          <Field label="Your name"><input className="input" required value={f.name} onChange={set('name')} /></Field>
          <div className="form-grid two">
            <Field label="Email"><input className="input" type="email" required value={f.email} onChange={set('email')} /></Field>
            <Field label="Password"><PasswordInput minLength={6} value={f.password} onChange={set('password')} autoComplete="new-password" /></Field>
            <Field label="Phone"><input className="input" value={f.phone} onChange={set('phone')} /></Field>
            <Field label="City"><input className="input" value={f.city} onChange={set('city')} /></Field>
          </div>

          {(role === 'BUSINESS' || role === 'CHARITY') && (
            <Field label={role === 'BUSINESS' ? 'Business name' : 'Organisation name'}>
              <input className="input" required value={f.organizationName} onChange={set('organizationName')} />
            </Field>
          )}
          {role === 'BUSINESS' && (
            <>
              <Field label="Address"><input className="input" required value={f.address} onChange={set('address')} /></Field>
              <div className="form-grid two">
                <Field label="Latitude (optional)"><input className="input" inputMode="decimal" value={f.latitude} onChange={set('latitude')} /></Field>
                <Field label="Longitude (optional)"><input className="input" inputMode="decimal" value={f.longitude} onChange={set('longitude')} /></Field>
              </div>
              <button type="button" className="btn ghost sm" onClick={useLocation}>📍 Use my location</button>
            </>
          )}
          {role === 'CHARITY' && (
            <>
              <Field label="Registration number"><input className="input" required value={f.registrationNumber} onChange={set('registrationNumber')} /></Field>
              <Field label="Document link (optional)" hint="Link to your registration certificate">
                <input className="input" type="url" value={f.documentUrl} onChange={set('documentUrl')} />
              </Field>
            </>
          )}

          <button className="btn block" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>

          {GOOGLE_ENABLED && (
            <>
              <div className="divider">or</div>
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <GoogleLogin onSuccess={onGoogle} onError={() => setError('Google sign-in failed')} shape="pill" text="signup_with" />
              </div>
            </>
          )}
          <p className="center small muted">Already registered? <Link to="/login">Log in</Link></p>
        </form>
      </div>
    </div>
  );
}
