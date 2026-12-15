/** Shared Supabase session, profile, and password-recovery state. */
import { isAuthApiError, type Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { identify, reset as resetAnalytics } from '@/lib/analytics';
import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type OwnProfile = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'id' | 'username' | 'display_name' | 'onboarding_completed_at'
>;

type AuthContextValue = {
  /** False until the persisted session and its profile request have settled. */
  initialized: boolean;
  session: Session | null;
  /** The signed-in user's own profile row; null when signed out. */
  profile: OwnProfile | null;
  /** Initial own-profile failure; null after a successful response. */
  profileError: unknown | null;
  /** True while the own profile request (including a retry) is in flight. */
  profileLoading: boolean;
  /** True between opening a reset-password link and setting a new password. */
  passwordRecovery: boolean;
  /** Refetch the profile row (call after updating it, e.g. setting username). */
  refreshProfile: () => Promise<void>;
  /** Clear the recovery flag once the new password has been saved. */
  finishPasswordRecovery: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}

async function fetchOwnProfile(userId: string): Promise<OwnProfile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, onboarding_completed_at')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    throw error;
  }
  return data;
}

/**
 * Auth params arrive in the URL fragment (implicit flow) or query (PKCE).
 * Returns null for URLs that are not auth callbacks.
 */
function parseAuthCallback(url: string) {
  const [beforeHash, hash] = url.split('#');
  const query = beforeHash.includes('?') ? beforeHash.slice(beforeHash.indexOf('?') + 1) : '';
  const params = new URLSearchParams(query);
  for (const [key, value] of new URLSearchParams(hash ?? '')) {
    params.set(key, value);
  }
  if (
    !params.has('access_token') &&
    !params.has('code') &&
    !params.has('error_description') &&
    !params.has('error_code')
  ) {
    return null;
  }
  return {
    accessToken: params.get('access_token'),
    refreshToken: params.get('refresh_token'),
    code: params.get('code'),
    type: params.get('type'),
    errorCode: params.get('error_code'),
    errorDescription: params.get('error_description'),
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessionLoaded(true);
    });
    const { data: subscription } = supabase.auth.onAuthStateChange((event, next) => {
      // No awaited Supabase calls in this callback (auth lock deadlock);
      // profile loading reacts to `session` via the query below.
      setSession(next);
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
      }
      if (event === 'SIGNED_OUT') {
        setPasswordRecovery(false);
        resetAnalytics();
        // Profile capsule results can contain owner-only rows. Remove them
        // immediately instead of retaining sensitive data until cache GC.
        queryClient.removeQueries({ queryKey: ['profile'] });
      }
    });
    return () => subscription.subscription.unsubscribe();
  }, [queryClient]);

  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (userId) {
      identify(userId);
    }
  }, [userId]);

  const profileQuery = useQuery({
    queryKey: ['profile', 'own', userId],
    queryFn: () => fetchOwnProfile(userId!),
    enabled: userId != null,
  });

  // Reset-password emails deep-link back into the app with session tokens.
  const url = Linking.useURL();
  const handledUrl = useRef<string | null>(null);
  useEffect(() => {
    if (!url || handledUrl.current === url) {
      return;
    }
    handledUrl.current = url;
    const callback = parseAuthCallback(url);
    if (!callback) {
      return;
    }
    // Alert rather than toast: AuthProvider mounts outside the ToastProvider.
    const showLinkError = (message: string) => Alert.alert('Password reset', message);
    if (callback.errorDescription || callback.errorCode) {
      showLinkError(
        callback.errorCode === 'otp_expired'
          ? 'That reset link has expired. Request a new one.'
          : 'That link is no longer valid. Request a new one.',
      );
      return;
    }
    if (callback.accessToken && callback.refreshToken) {
      const isRecovery = callback.type === 'recovery';
      supabase.auth
        .setSession({ access_token: callback.accessToken, refresh_token: callback.refreshToken })
        .then(({ error }) => {
          if (error) {
            showLinkError('That link is no longer valid. Request a new one.');
          } else if (isRecovery) {
            setPasswordRecovery(true);
          }
        });
    } else if (callback.code) {
      supabase.auth.exchangeCodeForSession(callback.code).then(({ error }) => {
        if (error) {
          showLinkError('That link is no longer valid. Request a new one.');
        } else if (Linking.parse(url).path?.includes('new-password')) {
          setPasswordRecovery(true);
        }
      });
    }
  }, [url]);

  const value = useMemo<AuthContextValue>(() => {
    const profile = (userId ? (profileQuery.data ?? null) : null) as OwnProfile | null;
    const profileError = userId && profileQuery.data === undefined && profileQuery.isError ? profileQuery.error : null;
    return {
      // `data === null` is a successful missing-profile response. Undefined
      // data plus an error must instead surface a retry state in the root.
      initialized: sessionLoaded && (userId == null || profileQuery.data !== undefined || profileQuery.isError),
      session,
      profile,
      profileError,
      profileLoading: userId != null && profileQuery.isFetching,
      passwordRecovery,
      refreshProfile: async () => {
        await queryClient.refetchQueries({ queryKey: ['profile', 'own', userId] });
      },
      finishPasswordRecovery: () => setPasswordRecovery(false),
    };
  }, [
    session,
    sessionLoaded,
    userId,
    profileQuery.data,
    profileQuery.error,
    profileQuery.isError,
    profileQuery.isFetching,
    passwordRecovery,
    queryClient,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// ---------------------------------------------------------------------------
// Actions — thin wrappers over supabase.auth so screens share error handling.
// ---------------------------------------------------------------------------

/**
 * `needsConfirmation` is true when signup returned no session — either email
 * confirmation is enabled (the user must click the link before a session
 * exists) or Supabase is obscuring an already-registered email. Callers must
 * handle it: without a session the routing guard never advances, so the screen
 * has to tell the user to check their inbox instead of dead-ending.
 */
export async function signUp(email: string, password: string): Promise<{ needsConfirmation: boolean }> {
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) {
    throw error;
  }
  return { needsConfirmation: data.session == null };
}

export async function logIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    throw error;
  }
}

export async function logOut(): Promise<void> {
  // Global sign-out revokes the refresh token server-side; if that fails
  // (offline, already-revoked session) still clear the local session.
  const { error } = await supabase.auth.signOut();
  if (error) {
    await supabase.auth.signOut({ scope: 'local' });
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  // In a dev build/TestFlight this resolves to veyra://new-password (the
  // scheme is allow-listed in config.toml); in Expo Go it is an exp:// URL,
  // which must be added to additional_redirect_urls to test the flow there.
  const redirectTo = Linking.createURL('new-password');
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) {
    throw error;
  }
}

export async function updatePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    throw error;
  }
}

/** True when `username` is free to claim without exposing unpublished profiles. */
export async function isUsernameAvailable(username: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('username_available', { candidate: username });
  if (error) {
    throw error;
  }
  return data;
}

/** Claim a username (+ optional display name). Throws `UsernameTakenError` on conflict. */
export class UsernameTakenError extends Error {
  constructor() {
    super('That username is taken.');
    this.name = 'UsernameTakenError';
  }
}

export async function claimUsername(userId: string, username: string, displayName: string | null): Promise<void> {
  const { error } = await supabase.from('profiles').update({ username, display_name: displayName }).eq('id', userId);
  if (error) {
    // 23505 = unique_violation: someone claimed it between the inline check
    // and the save. The DB constraint is the real enforcement (§7.1).
    if (error.code === '23505') {
      throw new UsernameTakenError();
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Error mapping — every auth failure shown to users goes through here (§7.1
// error states: email in use, invalid password, network, username, generic).
// ---------------------------------------------------------------------------

const NETWORK_ERROR_MESSAGE = "Can't reach Veyra. Check your connection and try again.";
const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.';

export function authErrorMessage(error: unknown): string {
  if (error instanceof UsernameTakenError) {
    return error.message;
  }
  if (isAuthApiError(error)) {
    switch (error.code) {
      case 'user_already_exists':
      case 'email_exists':
        return 'That email is already registered. Try logging in instead.';
      case 'invalid_credentials':
        return 'Incorrect email or password.';
      case 'weak_password':
        return 'That password is too weak. Use at least 6 characters.';
      case 'same_password':
        return 'Your new password must be different from the current one.';
      case 'validation_failed':
        return 'Enter a valid email address.';
      case 'over_email_send_rate_limit':
      case 'over_request_rate_limit':
        return 'Too many attempts. Wait a moment and try again.';
      case 'email_not_confirmed':
        return 'Confirm your email address first, then log in.';
      case 'session_expired':
      case 'session_not_found':
        return 'Your session expired. Log in again.';
      default:
        return GENERIC_ERROR_MESSAGE;
    }
  }
  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    if (message.includes('network request failed') || message.includes('failed to fetch')) {
      return NETWORK_ERROR_MESSAGE;
    }
  }
  return GENERIC_ERROR_MESSAGE;
}
