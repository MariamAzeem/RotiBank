import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Home, ShoppingBag, HandHeart, Package, LayoutDashboard, List, PlusCircle, ScanLine, Activity,
  Users, ShieldCheck, LogOut, FileSignature, Plus,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import NotificationBell from './NotificationBell';
import { initials } from '../utils';

const NAV = {
  CUSTOMER: [
    { to: '/customer', label: 'Home', icon: Home, end: true },
    { to: '/customer/orders', label: 'My orders', icon: ShoppingBag },
    { to: '/customer/community', label: 'Community', icon: HandHeart },
  ],
  CHARITY: [
    { to: '/charity', label: 'Donations', icon: Home, end: true },
    { to: '/charity/claims', label: 'My claims', icon: Package },
  ],
  BUSINESS: [
    { to: '/business', label: 'Home', icon: LayoutDashboard, end: true },
    { to: '/business/listings', label: 'Listings', icon: List },
    { to: '/business/new', label: 'Add', icon: Plus, fab: true },
    { to: '/business/pickup', label: 'Pickup', icon: ScanLine },
    { to: '/business/activity', label: 'Activity', icon: Activity },
  ],
  ADMIN: [
    { to: '/admin', label: 'Overview', icon: ShieldCheck, end: true },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/listings', label: 'Listings', icon: List },
  ],
};

// Business desktop nav also exposes the agreement screen (not in the mobile tab bar).
const EXTRA_DESKTOP = {
  BUSINESS: [{ to: '/business/agreement', label: 'Agreement', icon: FileSignature }],
};

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const items = NAV[user.role] || [];
  const desktop = [...items.filter((i) => !i.fab).slice(0, 1), ...(user.role === 'BUSINESS'
    ? [items.find((i) => i.fab) && { ...items.find((i) => i.fab), fab: false, label: 'New listing', icon: PlusCircle }]
    : []), ...items.filter((i) => !i.fab).slice(1), ...(EXTRA_DESKTOP[user.role] || [])].filter(Boolean);

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark">🍞</span> Roti Bank
          </div>
          <nav className="desk-nav">
            {desktop.map((i) => (
              <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => (isActive ? 'active' : '')}>
                {i.label}
              </NavLink>
            ))}
          </nav>
          <div className="grow" />
          {user.role === 'BUSINESS' && (
            <NavLink to="/business/agreement" className="icon-btn" title="Donation agreement" style={{ display: 'grid' }}>
              <FileSignature size={18} />
            </NavLink>
          )}
          <NotificationBell />
          <span className="avatar" title={user.name}>
            {user.picture ? <img src={user.picture} alt="" width="42" height="42" style={{ borderRadius: '50%' }} /> : initials(user.name)}
          </span>
          <button className="icon-btn" onClick={() => { logout(); navigate('/login'); }} aria-label="Log out" title="Log out">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <Outlet />

      <nav className="bottom-nav">
        {items.map((i) => (
          <NavLink
            key={i.to}
            to={i.to}
            end={i.end}
            className={({ isActive }) => `${i.fab ? 'fab ' : ''}${isActive ? 'active' : ''}`}
          >
            {i.fab ? (
              <span className="fab-circle"><i.icon size={26} /></span>
            ) : (
              <>
                <i.icon size={22} />
                {i.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </>
  );
}
