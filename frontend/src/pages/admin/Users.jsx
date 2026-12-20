import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { EmptyState, Spinner, StatusBadge } from '../../components/ui';
import { fmtDateTime } from '../../utils';

const ROLES = ['', 'CUSTOMER', 'BUSINESS', 'CHARITY', 'ADMIN'];

export default function Users() {
  const toast = useToast();
  const [role, setRole] = useState('');
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setUsers((await adminApi.users(role)).users || []);
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setLoading(false);
    }
  }, [role, toast]);
  useEffect(() => { load(); }, [load]);

  const toggle = async (u) => {
    const next = !(u.isActive ?? true);
    if (!next && !window.confirm(`Suspend ${u.name}?`)) return;
    setBusyId(u.id);
    try {
      await adminApi.setActive(u.id, next);
      toast(next ? 'Account reinstated' : 'Account suspended', 'ok');
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setBusyId(null);
      load();
    }
  };

  return (
    <div className="page">
      <div className="page-head"><h1>Users</h1></div>
      <div className="chips">
        {ROLES.map((r) => (
          <button key={r || 'all'} className={`chip${role === r ? ' active' : ''}`} onClick={() => setRole(r)}>
            {r ? r.charAt(0) + r.slice(1).toLowerCase() : 'All'}
          </button>
        ))}
      </div>
      {loading ? <Spinner /> : users.length === 0 ? <EmptyState emoji="👥" title="No users" /> : (
        <div className="card table-wrap">
          <table className="tbl">
            <thead><tr><th>Name</th><th>Role</th><th>Contact</th><th>Status</th><th>Joined</th><th /></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td><b>{u.organizationName || u.name}</b>{u.organizationName && <div className="small muted">{u.name}</div>}</td>
                  <td>{u.role}</td>
                  <td className="small">{u.email}<div className="muted">{u.city || u.phone || ''}</div></td>
                  <td>
                    {u.role === 'CHARITY' && <StatusBadge status={u.verificationStatus} />}{' '}
                    {u.isActive === false ? <span className="badge bad">Suspended</span> : <span className="badge ok">Active</span>}
                  </td>
                  <td className="muted">{fmtDateTime(u.createdAt)}</td>
                  <td>
                    {u.role !== 'ADMIN' && (
                      <button className={`btn sm ${u.isActive === false ? '' : 'danger'}`} disabled={busyId === u.id} onClick={() => toggle(u)}>
                        {u.isActive === false ? 'Reinstate' : 'Suspend'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
