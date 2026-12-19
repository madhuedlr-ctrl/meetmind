import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, formatUserFacingError } from './firebase';
import {
  ensureWorkspaceMeta,
  getOrCreateUserProfile,
  getStoredSeedVersion,
  isMicrosoftReset,
  listMeetings,
  syncMicrosoftWorkspace,
  updateUserProfile,
  updateWorkspaceMeta,
} from './firestore';
import { isLegacyMicrosoftSeed, MICROSOFT_SEED_VERSION } from './workspace-data';
import type { UserProfile, WorkspaceScope } from '../shared/types';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  workspace: WorkspaceScope;
  sampleSeeded: boolean;
  ready: boolean;
  authError: string;
  signInGoogle: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  registerEmail: (name: string, email: string, password: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
  setMemoryOn: (enabled: boolean) => Promise<void>;
  setDisplayName: (name: string) => Promise<void>;
  setWorkspace: (ws: WorkspaceScope) => Promise<void>;
  setSampleSeededState: (seeded: boolean) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [workspace, setWorkspaceState] = useState<WorkspaceScope>('live');
  const [sampleSeeded, setSampleSeeded] = useState(false);
  const [ready, setReady] = useState(false);
  const [authError, setAuthError] = useState('');

  const hydrateUser = useCallback(async (u: User) => {
    if (!u.emailVerified) {
      setProfile(null);
      return;
    }
    try {
      const [prof, meta] = await Promise.all([
        getOrCreateUserProfile({
          uid: u.uid,
          email: u.email || '',
          displayName: u.displayName || u.email?.split('@')[0] || 'User',
        }),
        ensureWorkspaceMeta(u.uid),
      ]);
      const activeWs: WorkspaceScope =
        meta.activeWorkspace === 'sample' && meta.sampleSeeded ? 'sample' : 'live';

      // Auto-populate an empty live workspace once (unless the user explicitly reset it),
      // and upgrade legacy msft_* stakeholder seeds cleanly without touching user records.
      if (activeWs === 'live' && !isMicrosoftReset(u.uid)) {
        const existingMeetings = await listMeetings(u.uid, 'live');
        if (existingMeetings.length === 0) {
          await syncMicrosoftWorkspace(u.uid, 'load', 'live');
        } else if (
          isLegacyMicrosoftSeed(existingMeetings) ||
          (existingMeetings.some((m) => m.id.startsWith('msft_')) &&
            getStoredSeedVersion(u.uid) !== MICROSOFT_SEED_VERSION)
        ) {
          await syncMicrosoftWorkspace(u.uid, 'refresh', 'live');
        }
      }

      setProfile(prof);
      setSampleSeeded(Boolean(meta.sampleSeeded));
      setWorkspaceState(activeWs);
      setAuthError('');
    } catch (err) {
      setAuthError(formatUserFacingError(err));
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        await hydrateUser(u);
      } else {
        setProfile(null);
        setWorkspaceState('live');
        setSampleSeeded(false);
      }
      setReady(true);
    });
    return unsub;
  }, [hydrateUser]);

  const signInGoogle = useCallback(async () => {
    setAuthError('');
    await signInWithPopup(auth, googleProvider);
  }, []);

  const mapAuthErr = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      return 'Email/Password sign-in is not enabled yet in Firebase Console. Use Google Sign-In, or enable Email/Password under Authentication → Sign-in method.';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Incorrect email or password.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'An account with this email already exists.';
    }
    if (code === 'auth/weak-password') {
      return 'Password must be at least 6 characters.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Sign-in window was closed before completing.';
    }
    return formatUserFacingError(err);
  };

  const signInEmail = useCallback(async (email: string, password: string) => {
    setAuthError('');
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      throw new Error(mapAuthErr(err));
    }
  }, []);

  const registerEmail = useCallback(async (name: string, email: string, password: string) => {
    setAuthError('');
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (name.trim()) {
        await updateProfile(cred.user, { displayName: name.trim() });
      }
      await sendEmailVerification(cred.user);
      setUser({ ...cred.user } as User);
    } catch (err) {
      throw new Error(mapAuthErr(err));
    }
  }, []);

  const resendVerification = useCallback(async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!auth.currentUser) return;
    await reload(auth.currentUser);
    const updated = auth.currentUser;
    setUser(updated);
    if (updated?.emailVerified) {
      await hydrateUser(updated);
    }
  }, [hydrateUser]);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const setMemoryOn = useCallback(
    async (enabled: boolean) => {
      if (!auth.currentUser) return;
      await updateUserProfile(auth.currentUser.uid, { memoryOn: enabled });
      setProfile((prev) => (prev ? { ...prev, memoryOn: enabled } : prev));
    },
    []
  );

  const setDisplayName = useCallback(async (name: string) => {
    if (!auth.currentUser) return;
    await updateUserProfile(auth.currentUser.uid, { displayName: name });
    setProfile((prev) => (prev ? { ...prev, displayName: name.trim() } : prev));
  }, []);

  const setWorkspace = useCallback(async (ws: WorkspaceScope) => {
    if (!auth.currentUser) return;
    setWorkspaceState(ws);
    await updateWorkspaceMeta(auth.currentUser.uid, { activeWorkspace: ws });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        workspace,
        sampleSeeded,
        ready,
        authError,
        signInGoogle,
        signInEmail,
        registerEmail,
        resendVerification,
        refreshUser,
        logout,
        setMemoryOn,
        setDisplayName,
        setWorkspace,
        setSampleSeededState: setSampleSeeded,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
