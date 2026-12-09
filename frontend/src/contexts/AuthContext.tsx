import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { onAuthStateChanged } from "firebase/auth";
import { api, ApiError } from "../lib/api";
import { clearDashboardCache } from "../lib/dashboardCache";
import {
  auth,
  isFirebaseConfigured,
  loginWithEmailPassword,
  loginWithGooglePopup,
  registerWithEmailPassword,
  resetEmailPassword,
  signOutFirebase,
  type AuthSession,
} from "../lib/firebase";
import type { Shop } from "../types";

interface AuthContextValue {
  session: AuthSession | null;
  shop: Shop | null;
  loading: boolean;
  isFirebaseConfigured: boolean;
  setShop: React.Dispatch<React.SetStateAction<Shop | null>>;
  refreshShop: (sessionOverride?: AuthSession | null) => Promise<Shop | null>;
  signInWithGmail: () => Promise<Shop | null>;
  signInWithEmail: (email: string, password: string) => Promise<Shop | null>;
  signUpWithEmail: (email: string, password: string) => Promise<Shop | null>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(auth));
  const sessionRef = useRef<AuthSession | null>(null);

  const updateSession = useCallback((next: AuthSession | null) => {
    sessionRef.current = next;
    setSession(next);
  }, []);

  const refreshShop = useCallback(
    async (sessionOverride?: AuthSession | null): Promise<Shop | null> => {
      const active =
        sessionOverride !== undefined ? sessionOverride : sessionRef.current;
      if (!active) {
        setShop(null);
        setLoading(false);
        return null;
      }
      try {
        const freshToken = auth?.currentUser
          ? await auth.currentUser.getIdToken()
          : active.token;
        const fetched = await api.getMyShop(freshToken);
        setShop(fetched);
        return fetched;
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          setShop(null);
          return null;
        }
        if (err instanceof ApiError && err.status === 401) {
          updateSession(null);
          setShop(null);
          return null;
        }
        // Do not crash initial auth bootstrap on transient network blip
        console.warn("Could not load shop profile:", err);
        return null;
      } finally {
        setLoading(false);
      }
    },
    [updateSession]
  );

  // Subscribe once to Firebase Auth state changes (no re-subscription loop)
  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        clearDashboardCache();
        updateSession(null);
        setShop(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const token = await fbUser.getIdToken();
        const nextSession: AuthSession = {
          uid: fbUser.uid,
          contact: fbUser.email || fbUser.phoneNumber || fbUser.uid,
          token,
        };
        // Resolve shop profile BEFORE exposing session so returning owners never flash /onboarding
        await refreshShop(nextSession);
        updateSession(nextSession);
      } catch {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [refreshShop, updateSession]);

  const signInWithGmail = async (): Promise<Shop | null> => {
    const next = await loginWithGooglePopup();
    setLoading(true);
    const fetchedShop = await refreshShop(next);
    updateSession(next);
    return fetchedShop;
  };

  const signInWithEmail = async (
    email: string,
    password: string
  ): Promise<Shop | null> => {
    const next = await loginWithEmailPassword(email, password);
    setLoading(true);
    const fetchedShop = await refreshShop(next);
    updateSession(next);
    return fetchedShop;
  };

  const signUpWithEmail = async (
    email: string,
    password: string
  ): Promise<Shop | null> => {
    const next = await registerWithEmailPassword(email, password);
    setLoading(true);
    const fetchedShop = await refreshShop(next);
    updateSession(next);
    return fetchedShop;
  };

  const sendPasswordReset = async (email: string): Promise<void> => {
    await resetEmailPassword(email);
  };

  const signOut = async () => {
    await signOutFirebase();
    clearDashboardCache();
    updateSession(null);
    setShop(null);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        shop,
        loading,
        isFirebaseConfigured,
        setShop,
        refreshShop,
        signInWithGmail,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
