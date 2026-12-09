import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onIdTokenChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import type { UserNotification, UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  notifications: UserNotification[];
  loading: boolean;
  darkMode: boolean;
  toggleDarkMode: () => void;
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (fullName: string, email: string, phone: string, password: string) => Promise<void>;
  claimAdminAccount: (fullName: string, email: string, password: string, passcode?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapFirebaseAuthError(err: unknown): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
  if (code === 'auth/popup-blocked') {
    return 'Browser blocked the Google sign-in popup. Please allow popups for this site or sign in with your email and password below.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in popup was closed before completing.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Google popup sign-in is not authorized for this preview hostname yet. Please use Email Sign-In or Register below.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting to Google authentication.';
  }
  return err instanceof Error ? err.message : 'Google Sign-In failed.';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  const authModeRef = useRef<'none' | 'firebase' | 'jwt'>('none');
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('railvista_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    window.localStorage.setItem('railvista_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  const updateSessionToken = useCallback((nextToken: string | null, mode: 'none' | 'firebase' | 'jwt') => {
    tokenRef.current = nextToken;
    authModeRef.current = mode;
    setToken(nextToken);
  }, []);

  const apiFetch = useCallback(async (url: string, options: RequestInit = {}) => {
    const headers = new Headers(options.headers || {});
    const activeToken = tokenRef.current;
    if (activeToken && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${activeToken}`);
    }
    if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(url, { ...options, headers });
  }, []);

  const loadMeWithToken = useCallback(async (authToken: string, throwOnError = false) => {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      const data = await res.json();
      setUser(data.user);
      setNotifications(data.notifications || []);
      return;
    }
    const errBody = await res.json().catch(() => ({}));
    setUser(null);
    setNotifications([]);
    if (throwOnError) {
      throw new Error(errBody.error || 'Unable to verify your sign-in session with the server.');
    }
  }, []);

  useEffect(() => {
    const unsub = onIdTokenChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          updateSessionToken(idToken, 'firebase');
          await loadMeWithToken(idToken, false);
        } catch {
          setUser(null);
        }
      } else if (authModeRef.current === 'firebase') {
        updateSessionToken(null, 'none');
        setUser(null);
        setNotifications([]);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [loadMeWithToken, updateSessionToken]);

  const refreshProfile = useCallback(async () => {
    if (tokenRef.current) {
      await loadMeWithToken(tokenRef.current, false);
    }
  }, [loadMeWithToken]);

  const loginWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken(true);
      updateSessionToken(idToken, 'firebase');
      await loadMeWithToken(idToken, true);
    } catch (err) {
      updateSessionToken(null, 'none');
      throw new Error(mapFirebaseAuthError(err));
    }
  }, [loadMeWithToken, updateSessionToken]);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to sign in.');
      updateSessionToken(data.token, 'jwt');
      setUser(data.user);
      await loadMeWithToken(data.token, true);
    },
    [loadMeWithToken, updateSessionToken]
  );

  const registerWithEmail = useCallback(
    async (fullName: string, email: string, phone: string, password: string) => {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: fullName.trim(), email: email.trim(), phone: phone.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to register.');
      updateSessionToken(data.token, 'jwt');
      setUser(data.user);
      await loadMeWithToken(data.token, true);
    },
    [loadMeWithToken, updateSessionToken]
  );

  const claimAdminAccount = useCallback(
    async (fullName: string, email: string, password: string, passcode?: string) => {
      const res = await fetch('/api/auth/claim-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: fullName.trim(), email: email.trim(), password, passcode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to claim admin account.');
      updateSessionToken(data.token, 'jwt');
      setUser(data.user);
      await loadMeWithToken(data.token, true);
    },
    [loadMeWithToken, updateSessionToken]
  );

  const logout = useCallback(async () => {
    try {
      await signOut(auth);
    } catch {
      // Ignore if signed in via JWT
    }
    updateSessionToken(null, 'none');
    setUser(null);
    setNotifications([]);
  }, [updateSessionToken]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        notifications,
        loading,
        darkMode,
        toggleDarkMode,
        apiFetch,
        loginWithGoogle,
        loginWithEmail,
        registerWithEmail,
        claimAdminAccount,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
