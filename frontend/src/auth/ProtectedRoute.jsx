import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, homeFor } from './AuthContext';
import { Spinner } from '../components/ui';

export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();

  if (loading) return <Spinner full />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;

  // Charities wait on a separate screen until an admin approves them.
  if (user.role === 'CHARITY') {
    if (!user.isApproved && pathname !== '/charity/pending') {
      return <Navigate to="/charity/pending" replace />;
    }
    if (user.isApproved && pathname === '/charity/pending') {
      return <Navigate to="/charity" replace />;
    }
  }
  return children;
}
