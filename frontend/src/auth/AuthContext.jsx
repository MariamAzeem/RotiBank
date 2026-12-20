import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi } from '../api';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export const homeFor = (user) => {
  if (!user) return '/login';
  switch (user.role) {
    case 'CUSTOMER': return '/customer';
    case 'CHARITY': return user.isApproved ? '/charity' : '/charity/pending';
    case 'BUSINESS': return '/business';
    case 'ADMIN': return '/admin';
    default: return '/login';
  }
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!localStorage.getItem('token'));

  const refresh = useCallback(async () => {
    try {
      const res = await authApi.me();
      setUser(res.user);
      return res.user;
    } catch {
      localStorage.removeItem('token');
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (localStorage.getItem('token')) refresh();
  }, [refresh]);

  const login = useCallback((token, nextUser) => {
    localStorage.setItem('token', token);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, logout, refresh }),
    [user, loading, login, logout, refresh]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
