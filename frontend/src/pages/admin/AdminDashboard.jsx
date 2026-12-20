import { useCallback, useEffect, useState } from 'react';
import { Building2, Gift, HandHeart, ShieldCheck, ShoppingBag, Store, Tag, Users as UsersIcon, FastForward } from 'lucide-react';
import { adminApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { EmptyState, Field, Kpi, Modal, Spinner } from '../../components/ui';
import { fmtDateTime, inFuture, localInputToIso } from '../../utils';

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];
const idOf = (u) => u.id || u._id;

// The guide doesn't name the response key for the community list, so take the first array in the reply.
const listOf = (res) => (res ? Object.values(res).find(Array.isArray) || [] : []);
// If an item wraps the user ({ user: {...}, reason }), merge them so the card can read either shape.
const flat = (x) => (x && typeof x.user === 'object' && x.user ? { ...x, ...x.user, id: x.user.id || x.user._id || x.id || x._id } : x);

function ReviewQueue({ title, items, kind, view, onApprove, onReject, busyId }) {
  const statusWord = { PENDING: 'waiting', APPROVED: 'approved', REJECTED: 'rejected' }[view];
  return (
    <div className="card stack">
      <h2>{title} <span className="badge orange">{items.length}</span></h2>
      {items.length === 0 ? (
        <EmptyState emoji={view === 'PENDING' ? '🎉' : '📭'} title={`Nobody ${statusWord} here`} />
      ) : items.map((u) => {
        const id = idOf(u);
        const reason = u.communityReason || u.reason;
        const ref = u.communityReference || u.reference;
        return (
          <div key={id} className="card flat stack" style={{ gap: 8 }}>
            <div className="row between wrap">
              <div>
                <h3>{kind === 'charity' ? (u.organizationName || u.name) : u.name}</h3>
                <div className="small muted">{u.name} · {u.email}{u.phone ? ` · ${u.phone}` : ''}</div>
              </div>
              <span className="small muted">Joined {fmtDateTime(u.createdAt)}</span>
            </div>
            {kind === 'charity' ? (
              <div className="small">
                Reg. no: <b>{u.registrationNumber || '—'}</b>
                {u.documentUrl && <> · <a href={u.documentUrl} target="_blank" rel="noreferrer">View document ↗</a></>}
              </div>
            ) : (
              <div className="small"><b>Reason:</b> {reason || '—'}{ref ? ` · Ref: ${ref}` : ''}</div>
            )}
            {view === 'REJECTED' && (u.rejectionReason || u.communityRejectionReason) && (
              <div className="small muted">Rejected: {u.rejectionReason || u.communityRejectionReason}</div>
            )}
            <div className="row">
              {view !== 'APPROVED' && (
                <button className="btn sm" disabled={busyId === id} onClick={() => onApprove(u)}>{view === 'REJECTED' ? 'Approve instead' : 'Approve'}</button>
              )}
              {view !== 'REJECTED' && (
                <button className="btn danger sm" disabled={busyId === id} onClick={() => onReject(u)}>{view === 'APPROVED' ? 'Revoke approval' : 'Reject'}</button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function AdminDashboard() {
  const toast = useToast();
  const [stats, setStats] = useState(null);
  const [charities, setCharities] = useState([]);
  const [community, setCommunity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [tab, setTab] = useState('charities');
  const [view, setView] = useState('PENDING');
  const [rejecting, setRejecting] = useState(null); // { kind, user }
  const [reason, setReason] = useState('');
  const [clock, setClock] = useState(inFuture(1));
  const [running, setRunning] = useState(false);

  const fetchAll = async (fn, statusKey) => {
    const parts = await Promise.all(STATUSES.map((st) => fn(st)
      .then((r) => listOf(r).map((x) => { const u = flat(x); return { ...u, _status: u[statusKey] || st }; }))
      .catch(() => [])));
    const byId = new Map();
    parts.flat().forEach((u) => byId.set(idOf(u), u)); // de-duplicate if the API ignores ?status=
    return [...byId.values()];
  };

  const load = useCallback(async () => {
    try {
      const [s, c, m] = await Promise.all([
        adminApi.stats(),
        fetchAll(adminApi.charities, 'verificationStatus'),
        fetchAll(adminApi.community, 'communityStatus'),
      ]);
      setStats(s.stats);
      setCharities(c);
      setCommunity(m);
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setLoading(false);
    }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const act = async (id, fn, msg) => {
    setBusyId(id);
    try { await fn(); toast(msg, 'ok'); } catch (err) { toast(errorMessage(err), 'err'); } finally { setBusyId(null); load(); }
  };

  const approve = (kind) => (u) => act(idOf(u),
    () => (kind === 'charity' ? adminApi.approveCharity(idOf(u)) : adminApi.approveCommunity(idOf(u))),
    'Approved');

  const confirmReject = async () => {
    const { kind, user } = rejecting;
    const id = idOf(user);
    setRejecting(null);
    await act(id, () => (kind === 'charity' ? adminApi.rejectCharity(id, reason || undefined) : adminApi.rejectCommunity(id, reason || undefined)), rejecting.user._status === 'APPROVED' ? 'Approval revoked' : 'Rejected');
    setReason('');
  };

  const runEngine = async (at) => {
    setRunning(true);
    try {
      const res = await adminApi.runLifecycle(at ? localInputToIso(at) : undefined);
      toast(res.message || (at ? `Simulated ${fmtDateTime(localInputToIso(at))}` : 'Engine ran'), 'ok');
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setRunning(false);
      load();
    }
  };

  if (loading) return <Spinner full />;
  const s = stats || {};
  const count = (o) => Object.values(o || {}).reduce((n, v) => n + (v?.count ?? 0), 0);

  return (
    <div className="page">
      <div className="page-head"><h1>Platform overview</h1></div>

      <div className="grid tiles mb">
        <Kpi icon={ShieldCheck} value={s.pendingCharities ?? 0} label="Pending charities" tone="orange" />
        <Kpi icon={HandHeart} value={s.verifiedCharities ?? 0} label="Verified charities" />
        <Kpi icon={Store} value={s.businesses ?? 0} label="Businesses" tone="navy" />
        <Kpi icon={UsersIcon} value={s.customers ?? 0} label="Customers" />
        <Kpi icon={Gift} value={s.activeDonations ?? 0} label="Active donations" tone="orange" />
        <Kpi icon={Tag} value={s.activeDiscounts ?? 0} label="Active discounts" />
        <Kpi icon={Building2} value={count(s.claims)} label="Claims" tone="navy" />
        <Kpi icon={ShoppingBag} value={count(s.orders)} label="Orders" />
      </div>

      <div className="card stack mb" style={{ background: 'linear-gradient(135deg, var(--navy), #33466a)', color: '#fff' }}>
        <div className="row"><FastForward size={20} /><h2 style={{ color: '#fff' }}>Demo clock</h2></div>
        <p className="small" style={{ opacity: 0.8 }}>
          Fast-forward the rescue ladder for a live demo. Pick a time to simulate (it never expires listings), or run the engine now.
        </p>
        <div className="row wrap">
          <input className="input" type="datetime-local" style={{ maxWidth: 240 }} value={clock} onChange={(e) => setClock(e.target.value)} />
          <button className="btn orange" disabled={running} onClick={() => runEngine(clock)}>{running ? 'Running…' : 'Fast-forward to this time'}</button>
          <button className="btn ghost" style={{ color: '#fff', borderColor: 'rgba(255,255,255,.4)' }} disabled={running} onClick={() => runEngine()}>Run now</button>
        </div>
        <div className="row wrap">
          {[1, 2, 3, 5].map((h) => (
            <button key={h} className="chip" onClick={() => setClock(inFuture(h))}>+{h}h</button>
          ))}
        </div>
      </div>

      <div className="segmented mb">
        <button className={tab === 'charities' ? 'active' : ''} onClick={() => setTab('charities')}>Charities ({charities.filter((u) => u._status === 'PENDING').length} pending)</button>
        <button className={tab === 'community' ? 'active' : ''} onClick={() => setTab('community')}>Community ({community.filter((u) => u._status === 'PENDING').length} pending)</button>
      </div>
      <div className="chips">
        {STATUSES.map((st) => (
          <button key={st} className={`chip${view === st ? ' active' : ''}`} onClick={() => setView(st)}>
            {st.charAt(0) + st.slice(1).toLowerCase()} ({(tab === 'charities' ? charities : community).filter((u) => u._status === st).length})
          </button>
        ))}
      </div>

      {tab === 'charities' ? (
        <ReviewQueue title="Charities" kind="charity" view={view} items={charities.filter((u) => u._status === view)} busyId={busyId}
          onApprove={approve('charity')} onReject={(user) => setRejecting({ kind: 'charity', user })} />
      ) : (
        <ReviewQueue title="Community applications" kind="community" view={view} items={community.filter((u) => u._status === view)} busyId={busyId}
          onApprove={approve('community')} onReject={(user) => setRejecting({ kind: 'community', user })} />
      )}

      {rejecting && (
        <Modal title={rejecting.user._status === 'APPROVED' ? 'Revoke approval' : 'Reject application'} onClose={() => setRejecting(null)}>
          <div className="stack">
            <Field label="Reason (optional)" hint="The applicant will see this.">
              <textarea className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <button className="btn danger block" onClick={confirmReject}>Confirm</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
