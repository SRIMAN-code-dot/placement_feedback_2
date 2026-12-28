import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setUnauthorizedHandler } from '../api/client';
import { useToast } from './ToastContext';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const { toast } = useToast();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState({
    college: 'PSG iTech',
    googleClientId: '',
    domain: 'psgitech.ac.in',
  });
  const [pwModalOpen, setPwModalOpen] = useState(false);

  const bootstrap = useCallback(async () => {
    try {
      const cfg = await api.get('/api/config');
      setConfig(cfg);
    } catch {}
    try {
      const me = await api.get('/api/auth/me');
      setUser(me.user);
      if (me.user?.mustChange) setPwModalOpen(true);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser((prev) => {
        if (prev) toast('Your session has expired — please sign in again.', 'err');
        return null;
      });
    });
  }, [toast]);

  const loginGoogle = useCallback(async (credential) => {
    const res = await api.post('/api/auth/google', { credential });
    setUser(res.user);
    if (res.user?.mustChange) setPwModalOpen(true);
    return res.user;
  }, []);

  const loginStudent = useCallback(async ({ email, password }) => {
    const res = await api.post('/api/auth/student-login', { email, password });
    setUser(res.user);
    if (res.user?.mustChange) setPwModalOpen(true);
    return res.user;
  }, []);

  const registerStudent = useCallback(async ({ email, name, department, batch, code, password }) => {
    const res = await api.post('/api/auth/register', { email, name, department, batch, code, password });
    setUser(res.user);
    if (res.user?.mustChange) setPwModalOpen(true);
    return res.user;
  }, []);

  const loginAdmin = useCallback(async ({ login, password, name }) => {
    const res = await api.post('/api/auth/login', { login, password, name });
    setUser(res.user);
    if (res.user?.mustChange) setPwModalOpen(true);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {}
    setUser(null);
    setPwModalOpen(false);
  }, []);

  const updateUser = useCallback((nextUser) => {
    setUser(nextUser);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        config,
        college: config.college || 'PSG iTech',
        pwModalOpen,
        setPwModalOpen,
        loginGoogle,
        loginStudent,
        registerStudent,
        loginAdmin,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
