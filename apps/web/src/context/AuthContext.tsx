'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { UserRole } from '@fincore/shared-types';
import { apiRequest } from '@/lib/apiClient';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  tenantId: string;
  mfaEnabled: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  setSession: (user: AuthUser, accessToken: string, refreshToken: string) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('fincore_access_token');
    if (!token) {
      setIsLoading(false);
      return;
    }
    apiRequest<AuthUser>('/auth/profile')
      .then((u) => setUser(u))
      .catch(() => {
        localStorage.removeItem('fincore_access_token');
        localStorage.removeItem('fincore_refresh_token');
      })
      .finally(() => setIsLoading(false));
  }, []);

  const setSession = (nextUser: AuthUser, accessToken: string, refreshToken: string) => {
    localStorage.setItem('fincore_access_token', accessToken);
    localStorage.setItem('fincore_refresh_token', refreshToken);
    setUser(nextUser);
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error during local cleanup
    }
    localStorage.removeItem('fincore_access_token');
    localStorage.removeItem('fincore_refresh_token');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, setSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
