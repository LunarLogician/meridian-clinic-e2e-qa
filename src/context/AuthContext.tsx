import React, {createContext, useCallback, useContext, useEffect, useState} from 'react';
import {apiRequest} from '../lib/apiClient';
import {SafeUser} from '../types/api';

interface RegisterPayload {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}

interface LoginPayload {
  email: string;
  password: string;
}

interface AuthContextValue {
  user: SafeUser | null;
  loading: boolean;
  login: (payload: LoginPayload) => Promise<SafeUser>;
  register: (payload: RegisterPayload) => Promise<SafeUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({children}: {children: React.ReactNode}) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiRequest<{user: SafeUser}>('/api/auth/me', {}, false);
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (payload: LoginPayload) => {
    const res = await apiRequest<{user: SafeUser}>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      false
    );
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const res = await apiRequest<{user: SafeUser}>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      false
    );
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest<{message: string}>(
        '/api/auth/logout',
        {method: 'POST'},
        false
      );
    } finally {
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{user, loading, login, register, logout, refreshUser}}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
