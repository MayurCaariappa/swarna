import { isAuthRetryableFetchError, type Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useConfirm } from "../components/ui/Confirm";
import { clearLocalData } from "../data/db";
import { dropRunningSync, SIGN_OUT_SYNC_MS, uploadPending } from "../data/sync";
import { stopPushOnSignOut } from "../lib/push";
import { supabase, supabaseConfigured } from "../lib/supabase";
import { withTimeLimit } from "../lib/timeLimit";
import type { PartnerLink, Profile } from "../lib/types";

interface Account {
  profile: Profile | null;
  link: PartnerLink | null;
  /** The other person: her partner, or the partner's owner. */
  counterpart: Profile | null;
}

interface AuthState extends Account {
  session: Session | null;
  /** True only on the very first load, before we know if anyone is signed in. */
  loading: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

const EMPTY: Account = { profile: null, link: null, counterpart: null };

// The account is cached on the phone so the app opens instantly — and offline.
const cacheKey = (uid: string) => `swarna.account.${uid}`;
const SESSION_KEY = "swarna.auth"; // matches storageKey in lib/supabase.ts

function readCache(uid: string): Account | null {
  try {
    const raw = localStorage.getItem(cacheKey(uid));
    return raw ? (JSON.parse(raw) as Account) : null;
  } catch {
    return null;
  }
}

function writeCache(uid: string, account: Account) {
  try {
    localStorage.setItem(cacheKey(uid), JSON.stringify(account));
  } catch {
    /* storage full / blocked — not fatal */
  }
}

/** The partner view keeps a copy of what she shares on this phone (PartnerData.tsx). */
function removePartnerCopy() {
  const keys = Array.from({ length: localStorage.length }, (_, i) =>
    localStorage.key(i),
  );
  for (const k of keys)
    if (k?.startsWith("swarna.partner")) localStorage.removeItem(k);
}

async function fetchAccount(uid: string): Promise<Account> {
  const [{ data: profile, error: pErr }, { data: link, error: lErr }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, role, display_name, timezone")
        .eq("id", uid)
        .single(),
      supabase
        .from("partner_links")
        .select("owner_id, partner_id, created_at")
        .or(`owner_id.eq.${uid},partner_id.eq.${uid}`)
        .maybeSingle(),
    ]);
  if (pErr) throw pErr;
  if (lErr) throw lErr;

  let counterpart: Profile | null = null;
  if (link) {
    const otherId = link.owner_id === uid ? link.partner_id : link.owner_id;
    const { data } = await supabase
      .from("profiles")
      .select("id, role, display_name, timezone")
      .eq("id", otherId)
      .maybeSingle();
    counterpart = data;
  }
  return { profile, link, counterpart };
}

/**
 * The login saved on this phone, read directly (no network). getSession()
 * waits to renew an expired token online — slow, and offline it fails — so
 * we open the app from this and let Supabase renew in the background.
 */
function storedSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    return s?.access_token && s.refresh_token && s.user?.id ? s : null;
  } catch {
    return null;
  }
}

// Read once at startup: a saved login plus a cached account = open instantly.
const boot = supabaseConfigured ? storedSession() : null;
const bootAccount = boot ? readCache(boot.user.id) : null;
const instant = Boolean(boot && bootAccount);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(
    instant ? boot : null,
  );
  const [account, setAccount] = useState<Account>(bootAccount ?? EMPTY);
  const [loading, setLoading] = useState(supabaseConfigured && !instant);

  const uid = session?.user.id;

  const load = useCallback(async (userId: string) => {
    try {
      const fresh = await fetchAccount(userId);
      setAccount(fresh);
      writeCache(userId, fresh);
    } catch {
      // Offline or server unreachable: keep whatever we have cached.
    }
  }, []);

  // Track sign-in state.
  useEffect(() => {
    if (!supabaseConfigured) return;
    supabase.auth.getSession().then(({ data, error }) => {
      const s = data.session;
      if (s) {
        setSession(s);
        const cached = readCache(s.user.id);
        if (cached) setAccount(cached);
        // If we have a cache, show the app right away and refresh in the background.
        if (cached) setLoading(false);
        load(s.user.id).finally(() => setLoading(false));
      } else if (
        boot &&
        storedSession() && // gone if she signed out while we were waiting
        error &&
        isAuthRetryableFetchError(error)
      ) {
        // Offline and the token couldn't be renewed: stay signed in with the
        // saved login. Supabase retries the renewal once we're back online.
        setSession(boot);
        if (bootAccount) setAccount(bootAccount);
        setLoading(false);
      } else {
        setSession(null);
        setLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // Only a real sign-out logs us out; a failed renewal while offline doesn't.
      if (s) setSession(s);
      if (event === "SIGNED_IN" && s) load(s.user.id);
      if (event === "SIGNED_OUT") {
        setSession(null);
        setAccount(EMPTY);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [load]);

  // Notice instantly when the partner link is created or removed, and
  // re-check whenever the app comes back to the foreground.
  useEffect(() => {
    if (!uid) return;
    const channel = supabase
      .channel(`links-${uid}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "partner_links" },
        () => load(uid),
      )
      .subscribe();
    const onVisible = () => document.visibilityState === "visible" && load(uid);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      supabase.removeChannel(channel);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [uid, load]);

  const confirm = useConfirm();
  const leaving = useRef(false); // ignore extra taps while sign-out is under way

  const signOut = useCallback(async () => {
    if (leaving.current) return;
    leaving.current = true;
    try {
      // Entries not uploaded yet exist only on this phone: never drop them silently.
      if (
        !(await uploadPending()) &&
        !(await confirm({
          title: "Some entries aren't backed up yet",
          message:
            "They're only on this phone, so signing out now would lose them for good. If you stay signed in, they'll upload once you have a connection.",
          action: "Sign out and lose them",
          cancel: "Stay signed in",
          danger: true,
        }))
      )
        return;
      if (uid) localStorage.removeItem(cacheKey(uid));
      dropRunningSync();
      removePartnerCopy();
      await clearLocalData(); // nothing private stays on the phone
      await stopPushOnSignOut().catch(() => {}); // needs the login, so before it goes
      // With an expired login and no connection, Supabase retries for ~25
      // seconds, then keeps the login. So don't wait long, and forget it here.
      await withTimeLimit(
        supabase.auth.signOut().catch(() => {}),
        navigator.onLine ? SIGN_OUT_SYNC_MS : 0,
      );
      if (storedSession()) {
        localStorage.removeItem(SESSION_KEY);
        setSession(null);
        setAccount(EMPTY);
      }
      removePartnerCopy(); // again, in case a refresh landed meanwhile
    } finally {
      leaving.current = false;
    }
  }, [uid, confirm]);

  const value = useMemo<AuthState>(
    () => ({
      session,
      loading,
      ...account,
      refresh: async () => {
        if (uid) await load(uid);
      },
      signOut,
    }),
    [session, loading, account, uid, load, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
