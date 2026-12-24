import type { Session } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getMeta, setMeta } from './db';
import { notifyChanged } from './events';
import { CurrentUser, LOCAL_USER_ID, setCurrentUser } from './session';
import { supabase } from './supabase';
import { claimLocalData, resetPullCursors } from './sync';

// Without an account the app works on this phone only. Signing in is optional and adds a backup and other devices.

type AuthCtx = {
  mode: 'loading' | 'local' | 'signed-in';
  user: CurrentUser;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<'signed-in' | 'confirm-email'>;
  signOut: () => Promise<void>;
};

const LOCAL: CurrentUser = { id: LOCAL_USER_ID, name: 'Me', email: null, online: false };
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ mode: AuthCtx['mode']; user: CurrentUser }>({ mode: 'loading', user: LOCAL });

  const apply = useCallback(async (s: Session | null) => {
    const user: CurrentUser = s ? { id: s.user.id, name: s.user.email ?? 'Me', email: s.user.email ?? null, online: true } : LOCAL;
    if (s) {
      if ((await getMeta('last_user_id')) !== user.id) await resetPullCursors();
      await setMeta('last_user_id', user.id);
      await claimLocalData(user.id);
    }
    setCurrentUser(user);
    setState({ mode: s ? 'signed-in' : 'local', user });
    notifyChanged();
  }, []);

  useEffect(() => {
    if (!supabase) {
      void apply(null);
      return;
    }
    // getSession reads the stored session, so this works offline too.
    supabase.auth.getSession().then(({ data }) => apply(data.session), () => apply(null));
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Not awaited here: Supabase holds a lock while this callback runs.
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') setTimeout(() => void apply(session), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [apply]);

  const value = useMemo<AuthCtx>(() => ({
    ...state,
    signIn: async (email, password) => {
      if (!supabase) throw new Error('No sync server configured.');
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw new Error(error.message);
    },
    signUp: async (email, password) => {
      if (!supabase) throw new Error('No sync server configured.');
      const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
      if (error) throw new Error(error.message);
      return data.session ? 'signed-in' : 'confirm-email';
    },
    signOut: async () => {
      if (supabase) await supabase.auth.signOut({ scope: 'local' });
      await apply(null);
    },
  }), [state, apply]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}
