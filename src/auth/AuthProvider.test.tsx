import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../data/db";
import { fake, supabase } from "../test/fakeSupabase";

vi.unmock("./AuthProvider"); // test the real provider (Supabase stays fake)

const cfg = vi.hoisted(() => ({ configured: true }));
vi.mock("../lib/supabase", async () => {
  const { supabase } = await import("../test/fakeSupabase");
  return {
    supabase,
    get supabaseConfigured() {
      return cfg.configured;
    },
  };
});

const UID = "owner-1";
const session = { access_token: "a", refresh_token: "r", user: { id: UID, email: "s@example.com" } };
const profile = { id: UID, role: "owner", display_name: "Sonal", timezone: "Europe/London" };
const partner = { id: "p-1", role: "partner", display_name: "Mayur", timezone: "Asia/Kolkata" };
const link = { owner_id: UID, partner_id: "p-1", created_at: "2026-11-01" };
const account = { profile, link: null, counterpart: null };

/** Loads a fresh copy of the provider (it reads the saved login once, at startup). */
async function load() {
  vi.resetModules();
  // Same fresh copies, so the provider and the test share one confirm sheet and sync engine.
  const { ConfirmProvider } = await import("../components/ui/Confirm");
  const sync = await import("../data/sync");
  return { ...(await import("./AuthProvider")), ConfirmProvider, sync };
}

async function show() {
  const { AuthProvider, useAuth, ConfirmProvider, sync } = await load();
  let api!: ReturnType<typeof useAuth>;
  function Probe() {
    api = useAuth();
    return (
      <output>
        {api.loading ? "loading" : "ready"}|{api.session?.user.id ?? "none"}|{api.profile?.display_name ?? "-"}|
        {api.counterpart?.display_name ?? "-"}
      </output>
    );
  }
  const r = render(
    <ConfirmProvider>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </ConfirmProvider>,
  );
  return { ...r, api: () => api, sync };
}

let authEvents: ((event: string, s: unknown) => void) | null;
beforeEach(() => {
  cfg.configured = true;
  authEvents = null;
  supabase.auth.onAuthStateChange.mockImplementation((cb: typeof authEvents) => {
    authEvents = cb;
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
});

const signedIn = () => supabase.auth.getSession.mockResolvedValue({ data: { session }, error: null });

describe("AuthProvider", () => {
  it("is signed out with no saved login", async () => {
    await show();
    expect(await screen.findByText(/^ready\|none\|-\|/)).toBeInTheDocument();
  });

  it("loads the account after sign-in, with her partner", async () => {
    signedIn();
    fake.tables.profiles = [profile, partner];
    fake.tables.partner_links = link;
    await show();
    expect(screen.getByText(/^loading/)).toBeInTheDocument();
    expect(await screen.findByText(/^ready\|owner-1\|Sonal\|/)).toHaveTextContent("Sonal|Sonal"); // fake returns the first profile
    expect(JSON.parse(localStorage.getItem(`swarna.account.${UID}`)!).link).toEqual(link);
  });

  it("works for the partner side of a link", async () => {
    signedIn();
    fake.tables.profiles = [profile];
    fake.tables.partner_links = { ...link, owner_id: "x", partner_id: UID };
    await show();
    await screen.findByText(/^ready/);
    const lookups = fake.calls.filter((c) => c.table === "profiles");
    expect(lookups.at(-1)!.filters).toContainEqual(["eq", "id", "x"]);
  });

  it("opens instantly from the saved login and cached account", async () => {
    localStorage.setItem("swarna.auth", JSON.stringify(session));
    localStorage.setItem(`swarna.account.${UID}`, JSON.stringify(account));
    fake.gate = new Promise(() => {}); // the server never answers
    supabase.auth.getSession.mockReturnValue(new Promise(() => {}));
    await show();
    expect(screen.getByText(/^ready\|owner-1\|Sonal/)).toBeInTheDocument();
  });

  it("shows the cached account while refreshing it", async () => {
    localStorage.setItem(`swarna.account.${UID}`, JSON.stringify(account));
    signedIn();
    fake.errors.profiles = { message: "offline" }; // refresh fails: cache stays
    await show();
    expect(await screen.findByText(/^ready\|owner-1\|Sonal/)).toBeInTheDocument();
  });

  it("stays signed in offline when the token can't be renewed", async () => {
    localStorage.setItem("swarna.auth", JSON.stringify(session));
    supabase.auth.getSession.mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError("offline", 0) });
    await show();
    expect(await screen.findByText(/^ready\|owner-1\|-/)).toBeInTheDocument();
  });

  it("also restores the cached account offline", async () => {
    localStorage.setItem("swarna.auth", JSON.stringify(session));
    localStorage.setItem(`swarna.account.${UID}`, JSON.stringify(account));
    supabase.auth.getSession.mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError("offline", 0) });
    await show();
    await waitFor(() => expect(supabase.auth.getSession).toHaveBeenCalled());
    expect(await screen.findByText(/^ready\|owner-1\|Sonal/)).toBeInTheDocument();
  });

  it("signs out when the saved login is rejected", async () => {
    localStorage.setItem("swarna.auth", JSON.stringify(session));
    supabase.auth.getSession.mockResolvedValue({ data: { session: null }, error: { message: "invalid" } });
    await show();
    expect(await screen.findByText(/^ready\|none/)).toBeInTheDocument();
  });

  it("ignores a broken or incomplete saved login and cache", async () => {
    localStorage.setItem("swarna.auth", "{oops");
    await show();
    expect(await screen.findByText(/^ready\|none/)).toBeInTheDocument();
    localStorage.setItem("swarna.auth", JSON.stringify({ access_token: "a" }));
    localStorage.setItem(`swarna.account.${UID}`, "{oops");
    signedIn();
    fake.errors.partner_links = { message: "x" };
    await show();
    expect(await screen.findAllByText(/^ready\|owner-1\|-/)).not.toHaveLength(0);
  });

  it("follows sign-in and sign-out events", async () => {
    fake.tables.profiles = [profile];
    await show();
    await screen.findByText(/^ready\|none/);
    await act(async () => authEvents!("SIGNED_IN", session));
    expect(await screen.findByText(/^ready\|owner-1\|Sonal/)).toBeInTheDocument();
    await act(async () => authEvents!("TOKEN_REFRESHED", null)); // a failed renewal doesn't sign out
    expect(screen.getByText(/^ready\|owner-1/)).toBeInTheDocument();
    await act(async () => authEvents!("SIGNED_OUT", null));
    expect(screen.getByText(/^ready\|none\|-/)).toBeInTheDocument();
  });

  it("refreshes on partner-link changes and when reopened", async () => {
    signedIn();
    fake.tables.profiles = [profile];
    const { unmount, api } = await show();
    await screen.findByText(/^ready\|owner-1/);
    const count = () => fake.calls.filter((c) => c.table === "partner_links").length;
    const before = count();
    await act(async () => fake.realtime[0]());
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await act(() => api().refresh());
    expect(count()).toBe(before + 3);
    unmount();
    expect(fake.removedChannels).toBe(1);
  });

  it("signs out: forgets the account and wipes the phone", async () => {
    signedIn();
    fake.tables.profiles = [profile];
    await db.meta.put({ key: "k", value: "v" });
    const { api } = await show();
    await screen.findByText(/^ready\|owner-1/);
    await act(() => api().signOut());
    expect(localStorage.getItem(`swarna.account.${UID}`)).toBeNull();
    expect(await db.meta.count()).toBe(0);
    expect(supabase.auth.signOut).toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(); // nothing waiting: no question
  });

  it("signing out also removes the partner's saved copy of her data", async () => {
    signedIn();
    fake.tables.profiles = [profile];
    localStorage.setItem("swarna.partner2.x", '{"periods":[]}');
    localStorage.setItem("swarna.partner2.y", '{"periods":[]}');
    localStorage.setItem(`swarna.welcomed.${UID}`, "1"); // not private: stays
    const { api } = await show();
    await screen.findByText(/^ready\|owner-1/);
    // A refresh that lands while sign-out is under way must not leave a copy either.
    supabase.auth.signOut.mockImplementation(async () => {
      localStorage.setItem("swarna.partner2.x", '{"periods":[]}');
      return { error: null };
    });
    await act(() => api().signOut());
    expect(localStorage.getItem("swarna.partner2.x")).toBeNull();
    expect(localStorage.getItem("swarna.partner2.y")).toBeNull();
    expect(localStorage.getItem(`swarna.welcomed.${UID}`)).toBe("1");
  });

  describe("signing out on a phone with notifications on", () => {
    const sub = { endpoint: "https://push.example/1", unsubscribe: vi.fn() };
    beforeEach(() => {
      sub.unsubscribe.mockResolvedValue(true);
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => sub } }) },
      });
      signedIn();
      fake.tables.profiles = [profile];
    });
    afterEach(() => {
      delete (navigator as { serviceWorker?: unknown }).serviceWorker;
    });

    it("stops them while still signed in (the server needs the login)", async () => {
      const { api } = await show();
      await screen.findByText(/^ready\|owner-1/);
      let removedBefore = 0;
      supabase.auth.signOut.mockImplementation(async () => {
        removedBefore = fake.writes("push_subscriptions", "delete").length;
        return { error: null };
      });
      await act(() => api().signOut());
      expect(removedBefore).toBe(1);
    });

    it("still signs out when stopping them fails", async () => {
      fake.errors.push_subscriptions = { message: "x" };
      sub.unsubscribe.mockRejectedValue(new Error("boom"));
      const { api } = await show();
      await screen.findByText(/^ready\|owner-1/);
      await act(() => api().signOut());
      expect(supabase.auth.signOut).toHaveBeenCalled();
    });
  });

  describe("signing out with entries not uploaded yet", () => {
    const entry = (patch = {}) => ({
      owner_id: UID, date: "2026-11-10", taken_at: "2026-11-10T20:00:00.000Z",
      deleted: false, updated_at: "2026-11-10T20:00:00.000Z", dirty: 1 as const, ...patch,
    });
    let stop: (() => void) | undefined;
    afterEach(() => {
      vi.useRealTimers();
      stop?.();
    });

    /** Signed in and syncing, with one entry logged since the last upload. */
    async function pending() {
      signedIn();
      fake.tables.profiles = [profile];
      const r = await show();
      await screen.findByText(/^ready\|owner-1/);
      stop = r.sync.startSync(UID);
      await r.sync.syncNow();
      await new Promise((done) => setTimeout(done, 30)); // let the queued second run finish
      await db.pillLogs.put(entry());
      return r;
    }
    const offline = () => vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const sheet = () => screen.findByRole("alertdialog", { name: "Some entries aren't backed up yet" });

    it("uploads them first, without asking", async () => {
      const { api } = await pending();
      await act(() => api().signOut());
      expect(fake.writes("pill_logs", "upsert")).toHaveLength(1);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(await db.pillLogs.count()).toBe(0);
      expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    });

    it("offline: keeps everything when she stays signed in", async () => {
      const { api } = await pending();
      offline();
      let done!: Promise<void>;
      act(() => void (done = api().signOut()));
      await sheet();
      expect(await db.pillLogs.count()).toBe(1); // nothing is wiped while asking
      await userEvent.click(screen.getByRole("button", { name: "Stay signed in" }));
      await done;
      expect(await db.pillLogs.toArray()).toEqual([entry()]);
      expect(localStorage.getItem(`swarna.account.${UID}`)).not.toBeNull();
      expect(supabase.auth.signOut).not.toHaveBeenCalled();
    });

    it("offline: wipes and signs out when she chooses to lose them", async () => {
      const { api } = await pending();
      offline();
      let done!: Promise<void>;
      act(() => void (done = api().signOut()));
      await sheet();
      await userEvent.click(screen.getByRole("button", { name: "Sign out and lose them" }));
      await done;
      expect(await db.pillLogs.count()).toBe(0);
      expect(localStorage.getItem(`swarna.account.${UID}`)).toBeNull();
      expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    });

    it("asks when the upload is too slow, and a late reply can't refill the phone", async () => {
      const { api, sync } = await pending();
      let release!: () => void;
      fake.gate = new Promise((r) => (release = r));
      fake.tables.pill_logs = [{ ...entry(), dirty: undefined, synced_at: "2026-11-10T20:00:01.000Z" }];
      vi.useFakeTimers({ toFake: ["setTimeout"] });
      let done!: Promise<void>;
      act(() => void (done = api().signOut()));
      act(() => void api().signOut()); // an impatient second tap changes nothing
      await vi.waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(0));
      await act(() => vi.advanceTimersByTimeAsync(sync.SIGN_OUT_SYNC_MS));
      vi.useRealTimers();
      await sheet();
      await userEvent.click(screen.getByRole("button", { name: "Sign out and lose them" }));
      await done;
      expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
      release();
      await new Promise((r) => setTimeout(r, 100));
      expect(await db.pillLogs.count()).toBe(0);
    });
  });

  describe("signing out when the login has expired and can't be renewed", () => {
    const offlineError = new AuthRetryableFetchError("offline", 0);
    beforeEach(() => {
      localStorage.setItem("swarna.auth", JSON.stringify(session));
      localStorage.setItem(`swarna.account.${UID}`, JSON.stringify(account));
      supabase.auth.getSession.mockResolvedValue({ data: { session: null }, error: offlineError });
    });
    const expectSignedOut = () => {
      expect(screen.getByText(/^ready\|none\|-/)).toBeInTheDocument();
      expect(localStorage.getItem("swarna.auth")).toBeNull();
      expect(localStorage.getItem(`swarna.account.${UID}`)).toBeNull();
    };

    it("signs out on this phone even though Supabase kept the login", async () => {
      supabase.auth.signOut.mockResolvedValue({ error: offlineError });
      const { api } = await show();
      await act(() => api().signOut());
      expectSignedOut();
    });

    it("also when Supabase fails outright", async () => {
      supabase.auth.signOut.mockRejectedValue(new Error("boom"));
      const { api } = await show();
      await act(() => api().signOut());
      expectSignedOut();
    });

    it("offline: doesn't wait for Supabase to give up, and a late startup check can't undo it", async () => {
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      let late!: (r: unknown) => void;
      supabase.auth.getSession.mockReturnValue(new Promise((r) => (late = r)));
      supabase.auth.signOut.mockReturnValue(new Promise(() => {}));
      const { api } = await show();
      await act(() => api().signOut());
      expectSignedOut();
      await act(async () => late({ data: { session: null }, error: offlineError }));
      expectSignedOut();
    });
  });

  it("does nothing on refresh / sign-out when signed out", async () => {
    const { api } = await show();
    await screen.findByText(/^ready\|none/);
    await act(() => api().refresh());
    await act(() => api().signOut());
    expect(fake.calls).toHaveLength(0);
  });

  it("survives storage that can't be written", async () => {
    signedIn();
    fake.tables.profiles = [profile];
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    await show();
    expect(await screen.findByText(/^ready\|owner-1\|Sonal/)).toBeInTheDocument();
  });

  it("does nothing when Supabase isn't configured", async () => {
    cfg.configured = false;
    localStorage.setItem("swarna.auth", JSON.stringify(session));
    await show();
    expect(screen.getByText(/^ready\|none/)).toBeInTheDocument();
    expect(supabase.auth.getSession).not.toHaveBeenCalled();
  });

  it("must be used inside the provider", async () => {
    const { useAuth } = await load();
    vi.spyOn(console, "error").mockImplementation(() => {});
    function Bad() {
      useAuth();
      return null;
    }
    expect(() => render(<Bad />)).toThrow("useAuth must be used inside <AuthProvider>");
  });
});
