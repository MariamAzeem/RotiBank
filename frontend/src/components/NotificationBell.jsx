import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { notificationsApi } from '../api';
import { fmtDateTime } from '../utils';

const ICON = {
  NUDGE: '⏰', RESCUE_STARTED: '🛟', RESCUE_AVAILABLE: '🛟', AUTO_DONATED: '🎁', NEW_DONATION: '🎁',
  ORDER_PLACED: '🛍️', CLAIM_CREATED: '📦', COMMUNITY_APPROVED: '✅', COMMUNITY_REJECTED: '❌',
  CHARITY_APPROVED: '✅', CHARITY_REJECTED: '❌',
};

// Polls GET /api/notifications every 45 seconds (guide: 30–60s).
export default function NotificationBell() {
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await notificationsApi.list();
      const list = res.notifications || [];
      setItems(list);
      setUnread(res.unreadCount ?? res.unread ?? list.filter((n) => !n.read).length);
    } catch {
      /* ignore polling errors */
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 45000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const readAll = async () => {
    try { await notificationsApi.readAll(); } catch { /* noop */ }
    load();
  };
  const readOne = async (n) => {
    if (n.read) return;
    try { await notificationsApi.read(n._id || n.id); } catch { /* noop */ }
    load();
  };

  return (
    <div className="relative" ref={ref}>
      <button className="icon-btn" onClick={() => { setOpen((o) => !o); if (!open) load(); }} aria-label="Notifications">
        <Bell size={19} />
        {unread > 0 && <span className="bell-dot">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="dropdown">
          <div className="row between" style={{ padding: '14px 16px' }}>
            <h3>Notifications</h3>
            {unread > 0 && <button className="btn sm ghost" onClick={readAll}>Mark all read</button>}
          </div>
          <div className="list">
            {items.length === 0 && <div className="empty small">Nothing yet</div>}
            {items.map((n) => (
              <div key={n._id || n.id} className={`notif${n.read ? '' : ' unread'}`} onClick={() => readOne(n)}>
                <span style={{ fontSize: '1.3rem' }}>{ICON[n.type] || '🔔'}</span>
                <div>
                  <b>{n.title}</b>
                  <p>{n.message}</p>
                  <time>{fmtDateTime(n.createdAt)}</time>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
