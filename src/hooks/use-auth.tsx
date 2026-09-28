'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
  type ReactNode,
} from 'react';
import { createClient } from '@/lib/supabase/client';
import type { User } from '@supabase/supabase-js';
import { DEFAULT_CURRENCY } from '@/lib/currency';
import {
  canEditSettings as canEditSettingsFor,
  canManageMembers as canManageMembersFor,
  canSendMessages as canSendMessagesFor,
  isAccountRole,
  type AccountRole,
} from '@/lib/auth/roles';

interface Profile {
  id: string;
  full_name: string | null;
  email: string;
  avatar_url: string | null;
  role: string | null;
  /**
   * Opted-in beta feature keys for this account. No current feature
   * reads this — Flows was the last user and went to soft-GA in PR
   * #134 — but the column survives for future beta gates.
   */
  beta_features: string[];
  account_id: string | null;
  account_role: AccountRole | null;
}

export interface Learner {
  id: string;
  display_name: string;
  timezone: string;
  locale: string;
  persona_mode: 'sokratis' | 'santai' | 'sarkas';
  scheduler_mode?: 'fixed' | 'adaptive' | 'hybrid';
  active_start_time?: string;
  active_end_time?: string;
  dnd_start_time?: string;
  dnd_end_time?: string;
}

interface AccountSummary {
  id: string;
  name: string;
  /** Default deal currency (ISO-4217). NOT NULL DEFAULT 'USD' in the
   *  DB (migration 021); narrowed to DEFAULT_CURRENCY when absent. */
  default_currency: string;
}

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  learner: Learner | null;
  /**
   * Session-level loading. Flips to false as soon as we know whether
   * a user is signed in, *without* waiting for the profile row. Use
   * this for chrome (sidebar / header) that can render with just the
   * user object.
   */
  loading: boolean;
  /**
   * Profile-row loading. Stays true until `fetchProfile` settles
   * (success, missing row, or error). Code that branches on
   * `profile.beta_features` MUST gate on this — otherwise it sees the
   * `{ loading: false, profile: null }` window during initial load
   * and may take the "not opted in" branch incorrectly.
   */
  profileLoading: boolean;
  learnerLoading: boolean;
  signOut: () => Promise<void>;
  /** Re-fetch the current user's profile row — call after a save from
   *  the settings form so header/sidebar reflect the change without a
   *  full page reload. */
  refreshProfile: () => Promise<void>;
  /** Re-fetch the current user's learner data — call after a save from
   *  the settings form so the UI reflects the change without a
   *  full page reload. */
  refreshLearner: (updated?: Learner | null) => Promise<void>;

  // ----------------------------------------------------------
  // Account-scoped context (added by the account-sharing series)
  //
  // All of these are nullable until `profileLoading` is false.
  // After the profile resolves they're guaranteed to be set,
  // because migration 017 made `account_id` / `account_role`
  // NOT NULL on `profiles`.
  // ----------------------------------------------------------

  /** Account id the current user belongs to. Null while loading. */
  accountId: string | null;
  /** Role within that account. Null while loading. */
  accountRole: AccountRole | null;
  /** Lightweight account meta — id + name + default_currency. Null while loading. */
  account: AccountSummary | null;
  /** Account default deal currency. Falls back to DEFAULT_CURRENCY
   *  while loading or when no account is resolved, so callers can use
   *  it unconditionally. */
  defaultCurrency: string;
  /** True if `accountRole === 'owner'`. */
  isOwner: boolean;
  /** True if `accountRole === 'admin'` (does NOT include owner — use canManageMembers for "admin or above"). */
  isAdmin: boolean;
  /** True if `accountRole === 'agent'`. */
  isAgent: boolean;
  /** True if `accountRole === 'viewer'`. */
  isViewer: boolean;
  /** True if the caller can manage members (admin+). */
  canManageMembers: boolean;
  /** True if the caller can edit account-wide settings (admin+). */
  canEditSettings: boolean;
  /** True if the caller can send messages and edit operational data (agent+). */
  canSendMessages: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * AuthProvider — wrap this around the dashboard layout.
 * Makes ONE getSession() call for the whole tree instead of one per
 * component, avoiding internal lock contention in the Supabase client.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [learner, setLearner] = useState<Learner | null>(null);
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [loading, setLoading] = useState(true);
  // Tracked separately from `loading`. The session settles fast (one
  // local cookie read); the profile fetch crosses the network and
  // settles later. Callers that gate on `profile.*` need to know which
  // window they're in — see the type doc above.
  const [profileLoading, setProfileLoading] = useState(true);
  const [learnerLoading, setLearnerLoading] = useState(true);

  // Shared across init, auth-state-change listener, and the exposed
  // refreshProfile() callback. Reads the current session's user id and
  // pulls the matching profile row along with its account summary.
  const fetchProfile = useCallback(async (userId: string) => {
    const supabase = createClient();
    setProfileLoading(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select(
          // `account:accounts!inner(id, name)` — explicit join on the
          // single FK profiles.account_id → accounts.id. `!inner` so a
          // missing account collapses to null rather than a half-
          // populated row (shouldn't happen post-017 NOT NULL, but
          // belt-and-braces against forks running older schemas).
          'id, full_name, email, avatar_url, role, beta_features, account_id, account_role, account:accounts!inner(id, name, default_currency)'
        )
        .eq('user_id', userId)
        .maybeSingle();

      if (error) {
        console.error('[AuthProvider] fetchProfile error:', {
          message: error.message,
          details: error.details,
          hint: error.hint,
          code: error.code,
        });
        return;
      }

      if (data) {
        // Supabase's typed client surfaces an embedded `!inner` row
        // as either an object or a single-element array depending on
        // the schema's inferred cardinality — normalise to the object
        // form before reading.
        const accountRaw = Array.isArray(data.account)
          ? (data.account[0] ?? null)
          : (data.account as {
              id: string;
              name: string;
              default_currency: string | null;
            } | null);
        // Narrow default_currency defensively: forks running pre-021
        // schemas won't have the column, so a missing/null value reads
        // as the safe USD fallback rather than crashing the picker.
        const accountRow: AccountSummary | null = accountRaw
          ? {
              id: accountRaw.id,
              name: accountRaw.name,
              default_currency: accountRaw.default_currency ?? DEFAULT_CURRENCY,
            }
          : null;

        // Narrow the DB enum into our AccountRole union. The DB
        // constraint should make this unconditional, but a future
        // migration that broadens the enum without updating TS would
        // otherwise crash here — fall back to null and let UI gates
        // treat the caller as least-privileged.
        const accountRole = isAccountRole(data.account_role)
          ? data.account_role
          : null;

        setProfile({
          id: data.id,
          full_name: data.full_name,
          email: data.email,
          avatar_url: data.avatar_url,
          role: data.role,
          // `beta_features` is `NOT NULL DEFAULT ARRAY[]` in the DB, but
          // narrow defensively in case the column hasn't been migrated yet
          // (older deployments running 011 lazily) — `null` reads as no
          // opt-ins, which is the safe default for any future beta gate.
          beta_features: data.beta_features ?? [],
          account_id: data.account_id ?? null,
          account_role: accountRole,
        });
        setAccount(accountRow);
      }
    } catch (err) {
      console.error('[AuthProvider] fetchProfile threw:', err);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  const fetchLearner = useCallback(async (userId: string) => {
    const supabase = createClient();
    setLearnerLoading(true);
    try {
      // `learners` is keyed by its own UUID, not the auth uid — the link table
      // is the only bridge. Querying `.eq('id', userId)` always missed, so
      // `learner` was permanently null in the browser. Both reads are covered
      // by RLS (learner_auth_links by auth.uid(), learners by
      // current_learner_id()), so no service role is needed here.
      const { data: link } = await supabase
        .from('learner_auth_links')
        .select('learner_id')
        .eq('auth_user_id', userId)
        .is('revoked_at', null)
        .order('verified_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!link?.learner_id) {
        // No link yet — most likely a fresh email-only signup. The signup
        // trigger (migration 017) provisions `profiles`/`accounts` but never
        // `learners`; that happens lazily in `learningSession()` on the first
        // Horizon API call. Ask the server to run that auto-provision now and
        // hand us the row, otherwise `learner` stays null in the browser until
        // a manual page reload. Failures degrade to the old null behaviour.
        try {
          const res = await fetch('/api/horizon/learner', {
            headers: { 'Content-Type': 'application/json' },
            cache: 'no-store',
          });
          if (res.ok) {
            const json = await res.json();
            if (json?.data) {
              setLearner({
                id: json.data.id,
                display_name: json.data.display_name,
                timezone: json.data.timezone,
                locale: json.data.locale,
                persona_mode: json.data.persona_mode,
                scheduler_mode: json.data.scheduler_mode ?? 'hybrid',
                active_start_time: json.data.active_start_time ?? '07:00:00',
                active_end_time: json.data.active_end_time ?? '22:00:00',
                dnd_start_time: json.data.dnd_start_time ?? '22:00:00',
                dnd_end_time: json.data.dnd_end_time ?? '07:00:00',
              });
            }
          }
        } catch (err) {
          console.warn('[AuthProvider] learner ensure fallback failed:', err);
        }
        return;
      }

      const { data, error } = await supabase
        .from('learners')
        .select(
          'id, display_name, timezone, locale, persona_mode, scheduler_mode, active_start_time, active_end_time, dnd_start_time, dnd_end_time'
        )
        .eq('id', link.learner_id)
        .maybeSingle();

      if (error) {
        console.error('[AuthProvider] fetchLearner error:', {
          message: error.message,
          details: error.details,
          hint: error.hint,
          code: error.code,
        });
        return;
      }

      if (data) {
        setLearner({
          id: data.id,
          display_name: data.display_name,
          timezone: data.timezone,
          locale: data.locale,
          persona_mode: data.persona_mode,
          scheduler_mode: data.scheduler_mode ?? 'hybrid',
          active_start_time: data.active_start_time ?? '07:00:00',
          active_end_time: data.active_end_time ?? '22:00:00',
          dnd_start_time: data.dnd_start_time ?? '22:00:00',
          dnd_end_time: data.dnd_end_time ?? '07:00:00',
        });
      }
    } catch (err) {
      console.error('[AuthProvider] fetchLearner threw:', err);
    } finally {
      setLearnerLoading(false);
    }
  }, []);

  useEffect(() => {
    const supabase = createClient();
    let mounted = true;

    const safetyTimer = setTimeout(() => {
      if (mounted) {
        console.warn('[AuthProvider] getSession() timed out after 3s');
        setLoading(false);
        setProfileLoading(false);
      }
    }, 3000);

    const init = async () => {
      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();

        if (error)
          console.error('[AuthProvider] getSession error:', error.message);

        if (!mounted) return;
        const currentUser = session?.user ?? null;
        setUser(currentUser);

        if (currentUser) {
          // Don't block session loading on profile fetch — chrome
          // (header, sidebar) can render from the user object alone,
          // profile enriches async. Callers that need to branch on
          // profile data gate on `profileLoading` instead.
          fetchProfile(currentUser.id);
          fetchLearner(currentUser.id);
        } else {
          // No user → no profile to load. Flip profileLoading off so
          // pages that gate on it don't wait forever on the logged-out
          // path (the route guard or redirect should fire instead).
          setProfileLoading(false);
        }
      } catch (err) {
        console.error('[AuthProvider] init threw:', err);
      } finally {
        if (mounted) setLoading(false);
        clearTimeout(safetyTimer);
      }
    };

    init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      const currentUser = session?.user ?? null;
      setUser(currentUser);

      if (currentUser) {
        fetchProfile(currentUser.id);
        fetchLearner(currentUser.id);
      } else {
        setProfile(null);
        setLearner(null);
        setAccount(null);
        setProfileLoading(false);
        setLearnerLoading(false);
      }

      setLoading(false);
    });

    return () => {
      mounted = false;
      clearTimeout(safetyTimer);
      subscription.unsubscribe();
    };
  }, [fetchProfile, fetchLearner]);

  const signOut = useCallback(async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setAccount(null);
    window.location.href = '/login';
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user?.id) return;
    await fetchProfile(user.id);
  }, [user, fetchProfile]);

  const refreshLearner = useCallback(
    async (updated?: Learner | null) => {
      if (updated !== undefined) {
        setLearner(updated);
        return;
      }
      if (!user?.id) return;
      await fetchLearner(user.id);
    },
    [user, fetchLearner]
  );

  // Derive the role booleans once per profile change rather than on
  // every consumer render. Cheap regardless, but the memo also gives
  // each derived value a stable identity for React.memo / useEffect
  // dependencies downstream.
  const derived = useMemo(() => {
    const role = profile?.account_role ?? null;
    return {
      accountRole: role,
      accountId: profile?.account_id ?? null,
      isOwner: role === 'owner',
      isAdmin: role === 'admin',
      isAgent: role === 'agent',
      isViewer: role === 'viewer',
      canManageMembers: role ? canManageMembersFor(role) : false,
      canEditSettings: role ? canEditSettingsFor(role) : false,
      canSendMessages: role ? canSendMessagesFor(role) : false,
    };
  }, [profile?.account_role, profile?.account_id]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        learner,
        loading,
        profileLoading,
        learnerLoading,
        signOut,
        refreshProfile,
        refreshLearner,
        account,
        defaultCurrency: account?.default_currency ?? DEFAULT_CURRENCY,
        ...derived,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

/**
 * useAuth — read the shared auth state from context.
 * Must be used inside an <AuthProvider>.
 */
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    // Fallback for components rendered outside the provider (shouldn't
    // happen in normal flow, but don't crash the page). Account state
    // collapses to least-privileged null — every `canX` boolean is
    // false so UI gates fail closed.
    return {
      user: null,
      profile: null,
      learner: null,
      loading: false,
      profileLoading: false,
      learnerLoading: false,
      signOut: async () => {
        window.location.href = '/login';
      },
      refreshProfile: async () => {},
      refreshLearner: async () => {},
      account: null,
      defaultCurrency: DEFAULT_CURRENCY,
      accountId: null,
      accountRole: null,
      isOwner: false,
      isAdmin: false,
      isAgent: false,
      isViewer: false,
      canManageMembers: false,
      canEditSettings: false,
      canSendMessages: false,
    };
  }
  return ctx;
}
