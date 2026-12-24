import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { getMeta, setMeta } from './db';
import { notifyChanged } from './events';
import { forgetModels } from './gemini';
import { SECRETS, setSecret } from './secrets';
import { CurrentUser, LOCAL, setCurrentUser } from './session';
import { DEFAULTS } from './settings';
import { openedFrom, supabase, WEB_URL } from './supabase';
import { claimLocalData, forgetAccount, resetPullCursors, syncIdle } from './sync';
import { useTheme } from './theme';

// Everyone has their own account, and each device shows only the plants of the account that is signed in.
// Without a sync server ('local') the app works on one device, without accounts.

type Mode = 'loading' | 'local' | 'signed-out' | 'signed-in';
type AuthCtx = {
  mode: Mode;
  user: CurrentUser;
  /** The user opened the link from a "forgot password" email. */
  recovering: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<'signed-in' | 'confirm-email'>;
  sendReset: (email: string) => Promise<void>;
  setPassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthCtx | null>(null);

function explain(e: { message: string; code?: string; name?: string; status?: number }): Error {
  const known: Record<string, string> = {
    invalid_credentials: "This email and password don't match. Check them and try again.",
    email_not_confirmed: 'Confirm your account first: open the link in the email from PlantPal.',
    user_already_exists: 'There is already an account with this email. Sign in instead.',
    email_exists: 'There is already an account with this email. Sign in instead.',
    weak_password: 'Choose a stronger password: at least 8 characters.',
    same_password: 'Choose a password you are not using now.',
    signup_disabled: "New accounts can't be created right now.",
    over_email_send_rate_limit: 'Too many emails were sent. Try again in an hour.',
    over_request_rate_limit: 'Too many attempts. Wait a few minutes and try again.',
    email_address_invalid: "This email address isn't valid.",
    validation_failed: "This email address isn't valid.",
    session_not_found: 'Your session has ended. Sign in again.',
  };
  if (e.name === 'AuthRetryableFetchError' || e.status === 0) return new Error("Couldn't reach PlantPal. Check your internet connection.");
  return new Error(known[e.code ?? ''] ?? e.message);
}

const check = (error: Parameters<typeof explain>[0] | null) => {
  if (error) throw explain(error);
};
const client = () => {
  if (!supabase) throw new Error('This version of PlantPal has no accounts.');
  return supabase;
};

// Account changes run one after another, so a quick sign-out and sign-in can't mix two accounts.
let queue: Promise<void> = Promise.resolve();

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ mode: Mode; user: CurrentUser }>({ mode: 'loading', user: LOCAL });
  const { update } = useTheme();
  const [recovering, setRecovering] = useState(openedFrom.recovery);

  useEffect(() => {
    if (!supabase) {
      setState({ mode: 'local', user: LOCAL });
      return;
    }
    const enter = async (user: CurrentUser) => {
      if ((await getMeta('last_user_id')) !== user.id) await resetPullCursors();
      await setMeta('last_user_id', user.id);
      await setMeta('user', JSON.stringify(user));
      await claimLocalData(user.id);
      setCurrentUser(user);
      setState((s) => (s.mode === 'signed-in' && s.user.id === user.id && s.user.email === user.email ? s : { mode: 'signed-in', user }));
      notifyChanged();
    };
    const leave = async () => {
      await setMeta('user', null);
      setCurrentUser(LOCAL);
      setRecovering(false);
      setState({ mode: 'signed-out', user: LOCAL });
      notifyChanged();
    };
    const next = (work: () => Promise<void>) => {
      queue = queue.then(work).catch((e) => console.warn('[auth]', e));
    };
    next(async () => {
      // The account that was signed in last opens at once. This also keeps the app usable without internet,
      // when an expired session can't be renewed.
      const known = await getMeta('user');
      if (known && !openedFrom.recovery) await enter(JSON.parse(known) as CurrentUser);
    });
    void supabase.auth.getSession().then(({ data, error }) => next(async () => {
      if (data.session) await enter({ id: data.session.user.id, email: data.session.user.email ?? null });
      else if (!error || !(await getMeta('user'))) await leave();
    }));
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Not awaited here: Supabase holds a lock while this callback runs.
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (event === 'SIGNED_OUT') next(leave);
      else if (session && event !== 'INITIAL_SESSION' && event !== 'TOKEN_REFRESHED') next(() => enter({ id: session.user.id, email: session.user.email ?? null }));
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo<AuthCtx>(() => ({
    ...state,
    recovering,
    signIn: async (email, password) => check((await client().auth.signInWithPassword({ email: email.trim(), password })).error),
    signUp: async (email, password) => {
      const { data, error } = await client().auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: WEB_URL || undefined } });
      check(error);
      return data.session ? 'signed-in' : 'confirm-email';
    },
    sendReset: async (email) => check((await client().auth.resetPasswordForEmail(email.trim(), { redirectTo: WEB_URL || undefined })).error),
    setPassword: async (password) => {
      check((await client().auth.updateUser({ password })).error);
      setRecovering(false);
    },
    signOut: async () => {
      const { user } = state;
      await syncIdle();
      await client().auth.signOut({ scope: 'local' });
      await queue;
      await forgetAccount(user.id);
      // Personal things that are not part of the synced data.
      for (const name of SECRETS) await setSecret(name, '');
      forgetModels();
      update({ hemisphere: DEFAULTS.hemisphere, photoConsent: false });
      notifyChanged();
    },
  }), [state, recovering, update]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}
