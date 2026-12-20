import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';

export default function PendingApproval() {
  const { user, refresh, logout } = useAuth();
  const navigate = useNavigate();
  const [checking, setChecking] = useState(false);
  const rejected = user.verificationStatus === 'REJECTED';

  const check = async () => {
    setChecking(true);
    const u = await refresh(); // GET /auth/me, ProtectedRoute then redirects if approved
    setChecking(false);
    if (u?.isApproved) navigate('/charity');
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card card stack center" style={{ gap: 14 }}>
        <div style={{ fontSize: '3.5rem' }}>{rejected ? '😔' : '⏳'}</div>
        <h1>{rejected ? 'Verification was not approved' : 'Waiting for approval'}</h1>
        <p className="muted">
          {rejected
            ? 'An admin reviewed your organisation and could not approve it yet.'
            : `Thanks, ${user.organizationName || user.name}. An admin is verifying your registration. You will see donations as soon as you are approved.`}
        </p>
        {rejected && user.rejectionReason && <div className="alert err">Reason: {user.rejectionReason}</div>}
        <button className="btn block" onClick={check} disabled={checking}>{checking ? 'Checking…' : 'Check again'}</button>
        <button className="btn ghost block" onClick={() => { logout(); navigate('/login'); }}>Log out</button>
      </div>
    </div>
  );
}
