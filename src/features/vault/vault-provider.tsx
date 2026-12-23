"use client";

import * as React from "react";

import { desktopBridge } from "@/lib/desktop";
import { createVault, resetVault, rewrapVault as rewrapVaultAction, saveVaultSettings } from "./actions";
import { addFailure, clearAttempts, MAX_TRIES, readAttempts, type Attempts } from "./attempts";
import { VAULT_CHANNEL } from "./channel";
import { getVault } from "./get-vault";
import { vaultMaterialSchema } from "./schemas";
import { DEFAULT_VAULT_SETTINGS, type VaultSettings } from "./settings";
import { masterPasswordStrength, MASTER_MIN_STRENGTH } from "./strength";
import { VaultConfirmDialog } from "./vault-confirm-dialog";
import {
  createVaultMaterial,
  decryptSecret,
  encryptSecret,
  rewrapVault,
  unwrapDataKey,
  webCryptoAvailable,
  type SecretValue,
  type VaultMaterial,
} from "./crypto";

// reason only for the master password: "wrong" = a wrong password (the attempt was counted), "blocked" = a 5 minute
// break after failed attempts; "exists" only on creation = the vault is already there and waits to be unlocked; no
// reason = any other error (network, vault locked in the meantime)
type Failure = { ok: false; message: string; reason?: "wrong" | "blocked" | "exists" };
export type VaultResult = { ok: true } | Failure;

export type VaultState = {
  status: "loading" | "none" | "locked" | "unlocked" | "unsupported";
  generation: number | null;
  createdAt: string | null;
  remainingMs: number;
  setup(password: string): Promise<VaultResult>;
  unlock(password: string): Promise<VaultResult>;
  lock(): void;
  encrypt(text: string): Promise<SecretValue>;
  decrypt(v: SecretValue): Promise<string | null>;
  changePassword(oldPw: string, newPw: string): Promise<VaultResult>;
  reset(): Promise<{ ok: true; cleared: number } | { ok: false; message: string }>;
  onStaleGeneration(): void;
  settings: VaultSettings;
  saveSettings(patch: Partial<VaultSettings>): Promise<VaultResult>;
  // With "Pytaj o hasło przy podglądzie" on, opens a dialog; false = cancelled or the vault locked
  confirmReveal(): Promise<boolean>;
  // Closes that dialog like "Anuluj"; it lies above the route, so a screen calls this when it is left, and a typed
  // master password does not stay
  cancelReveal(): void;
  userId: string | null;
  attempts: Attempts;
  // The first load failed (the status stays "loading")
  loadFailed: boolean;
  retry(): void;
  // The draft of the password dialog, only encrypted with the vault key; it survives a lock and is gone after a reset
  // or an account change
  draft: React.RefObject<SecretValue | null>;
  // Encrypts and remembers the draft, the newest one stays; null = the draft is no longer needed (saved or discarded)
  saveDraft(text: string | null): Promise<void>;
  // The plain draft; null = there is none, the vault is closed, or the draft was unreadable and has just been removed
  readDraft(): Promise<string | null>;
  // true once when the draft was lost without being saved or discarded: the vault was created anew in another tab or
  // the draft cannot be read
  takeDraftLoss(): boolean;
  // Whether the last lock came by itself after idleness (and not from the button or a vault change elsewhere)
  idleLock: React.RefObject<boolean>;
};

// How often an unlocked tab checks that its session still exists
const SESSION_CHECK_MS = 60_000;
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "touchstart", "wheel", "scroll"] as const;
const NOT_SAVED = "Nie zapisano. Sejf musi być odblokowany.";
const VAULT_ERROR = "Nie udało się połączyć z sejfem. Spróbuj ponownie.";
const LOCKED = "Sejf został zablokowany. Spróbuj ponownie.";
const TOO_WEAK = "Hasło główne jest za słabe. Wymagane co najmniej „Mocne”.";

const VaultContext = React.createContext<VaultState | null>(null);

export function useVault(): VaultState {
  const ctx = React.useContext(VaultContext);
  if (!ctx) throw new Error("useVault wymaga VaultProvider");
  return ctx;
}

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = React.useState<VaultState["status"]>("loading");
  const [generation, setGeneration] = React.useState<number | null>(null);
  const [createdAt, setCreatedAt] = React.useState<string | null>(null);
  const [remainingMs, setRemainingMs] = React.useState(0);
  const [userId, setUserId] = React.useState<string | null>(null);
  const userIdRef = React.useRef<string | null>(null);
  const [attempts, setAttempts] = React.useState<Attempts>({ left: MAX_TRIES, until: null });
  const [loadFailed, setLoadFailed] = React.useState(false);
  const draft = React.useRef<SecretValue | null>(null);
  const draftRequestRef = React.useRef(0);
  const draftLostRef = React.useRef(false);
  const idleLock = React.useRef(false);
  const [settings, setSettings] = React.useState<VaultSettings>(DEFAULT_VAULT_SETTINGS);
  // The lock time is in a ref, because callbacks and the activity listener read it
  const lockMsRef = React.useRef(DEFAULT_VAULT_SETTINGS.lockMin * 60_000);
  // The current password question on reveal (null = the dialog is closed)
  const [question, setQuestion] = React.useState<{ requestId: number; resolve: (ok: boolean) => void } | null>(null);
  const questionRef = React.useRef<typeof question>(null);
  const questionRequestRef = React.useRef(0);
  const answer = React.useCallback((ok: boolean) => {
    questionRef.current?.resolve(ok);
    questionRef.current = null;
    setQuestion(null);
  }, []);

  // The data key (a non-exportable CryptoKey) only in memory, never in React state or browser storage
  const keyRef = React.useRef<CryptoKey | null>(null);
  const generationRef = React.useRef<number | null>(null);
  // The material from the server (the wrapped key) with updated_at for an optimistic password change
  const materialRef = React.useRef<(VaultMaterial & { updated_at: string }) | null>(null);
  const deadlineRef = React.useRef(0);
  // The epoch grows on every lock, reset and unmount: slow async operations with an old epoch must not set the key
  const epochRef = React.useRef(0);
  // Whether the first getVault succeeded (on a network error the status stays "loading")
  const loadedRef = React.useRef(false);

  // Lock: clears the reference to the key and stops the countdown
  const lock = React.useCallback(() => {
    epochRef.current += 1;
    keyRef.current = null;
    idleLock.current = false;
    deadlineRef.current = 0;
    setRemainingMs(0);
    setStatus((s) => (s === "unlocked" ? "locked" : s));
    answer(false);
  }, [answer]);

  // The button locks the vault in the other tabs too; idleness alone does not, because someone may be working in
  // another tab
  const channelRef = React.useRef<BroadcastChannel | null>(null);
  const lockEverywhere = React.useCallback(() => {
    lock();
    channelRef.current?.postMessage("lock");
  }, [lock]);

  // The counter state for the screen; the same object when nothing changed
  const refreshAttempts = React.useCallback(() => {
    if (!userIdRef.current) return;
    const next = readAttempts(userIdRef.current);
    setAttempts((a) => (a.left === next.left && a.until === next.until ? a : next));
  }, []);

  // Another tab saved a failure or cleared the counter
  React.useEffect(() => {
    window.addEventListener("storage", refreshAttempts);
    return () => window.removeEventListener("storage", refreshAttempts);
  }, [refreshAttempts]);

  // The end of the 5 minutes; checked every second instead of one timer, which gets lost when the computer sleeps or
  // the clock changes
  React.useEffect(() => {
    if (attempts.until === null) return;
    const id = setInterval(refreshAttempts, 1000);
    return () => clearInterval(id);
  }, [attempts.until, refreshAttempts]);

  // Fetches the vault from the server and brings the material, generation and status in line with it. Drops the answer
  // if the epoch changed in the meantime; a changed generation or a missing vault clears the key.
  const refresh = React.useCallback(async (): Promise<boolean> => {
    const epoch = epochRef.current;
    const res = await getVault().catch(() => null);
    if (epoch !== epochRef.current) return false;
    if (!res?.ok) {
      // Signed out in another tab: the key is gone at once, and a reload leads to the sign-in page. On the first read
      // the tab has just been loaded, so reloading could loop.
      if (res?.signedOut && loadedRef.current) {
        lock();
        window.location.reload();
      }
      if (!loadedRef.current) setLoadFailed(true);
      return false;
    }
    loadedRef.current = true;
    setLoadFailed(false);
    if (res.settings) {
      setSettings(res.settings);
      lockMsRef.current = res.settings.lockMin * 60_000;
      // A shorter time chosen in another tab counts at once
      if (keyRef.current) deadlineRef.current = Math.min(deadlineRef.current, Date.now() + lockMsRef.current);
    }

    // Another account (signed in from a second tab) may have the same generation number, so it is checked separately;
    // it locks even without a key, to cancel an unlock attempt of the previous account
    const otherAccount = userIdRef.current !== null && userIdRef.current !== res.userId;
    const otherKey = generationRef.current !== null && generationRef.current !== (res.vault?.generation ?? null);
    // Another account is not told about the draft of the previous one
    if (otherAccount) draftLostRef.current = false;
    else if (otherKey && draft.current) draftLostRef.current = true;
    if (otherAccount || otherKey) draft.current = null;
    if (otherAccount || (otherKey && keyRef.current)) lock();
    userIdRef.current = res.userId;
    setUserId(res.userId);
    refreshAttempts();
    if (!res.vault) {
      materialRef.current = null;
      generationRef.current = null;
      setGeneration(null);
      setCreatedAt(null);
      setStatus("none");
      return true;
    }
    materialRef.current = {
      kdf: res.vault.kdf,
      wrapped_key: res.vault.wrapped_key,
      wrap_iv: res.vault.wrap_iv,
      updated_at: res.vault.updated_at,
    };
    generationRef.current = res.vault.generation;
    setGeneration(res.vault.generation);
    setCreatedAt(res.vault.created_at);
    setStatus(keyRef.current ? "unlocked" : "locked");
    return true;
  }, [lock, refreshAttempts]);

  const retry = React.useCallback(() => {
    setLoadFailed(false);
    void refresh();
  }, [refresh]);

  // Start: without WebCrypto the vault is unsupported, otherwise the material is loaded
  React.useEffect(() => {
    // The status is set after a microtask, not synchronously in the effect body
    void Promise.resolve().then(() => {
      if (!webCryptoAvailable()) setStatus("unsupported");
      else return refresh();
    });
    return () => {
      // Unmounting the provider also releases the key and cancels running operations
      epochRef.current += 1;
      keyRef.current = null;
      draft.current = null;
    };
  }, [refresh]);

  React.useEffect(() => {
    // A lock cancels a vault read in progress, so the first one must start over, otherwise the tab would stay on
    // "Wczytywanie…"
    const lockAndReload = () => {
      lock();
      if (!loadedRef.current && webCryptoAvailable()) void refresh();
    };
    // The browser may keep a left page in memory and bring it back with the key after "back"
    const onPageHide = (e: PageTransitionEvent) => {
      if (e.persisted) lockAndReload();
    };
    window.addEventListener("pagehide", onPageHide);
    const desktop = desktopBridge();
    // The desktop app hid its window, or the computer was locked or put to sleep
    const stopCommands = desktop?.onCommand((command) => command === "lock-vault" && lockAndReload());
    // The desktop app refreshes the page after a long time; an unsaved password is only in memory
    const keepDraft = (e: BeforeUnloadEvent) => {
      if (draft.current) e.preventDefault();
    };
    if (desktop) window.addEventListener("beforeunload", keepDraft);
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(VAULT_CHANNEL);
    channelRef.current = channel;
    if (channel)
      channel.onmessage = (e: MessageEvent) => {
        if (e.data === "settings") return void refresh();
        if (e.data !== "reset") return lockAndReload();
        // With an unsaved password on the screen, wait until the user copies it: the old key opens nothing anyway, the
        // server rejects the save, and only then the dialog closes the vault (onStaleGeneration)
        if (keyRef.current && draft.current) return;
        lock();
        void refresh();
      };
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", keepDraft);
      stopCommands?.();
      channelRef.current = null;
      channel?.close();
    };
  }, [lock, refresh]);

  // The session may end on another device or in another tab. Only then refresh() runs, because it would drop an unsaved
  // draft after a reset elsewhere.
  const checkSession = React.useCallback(async () => {
    const epoch = epochRef.current;
    const res = await getVault().catch(() => null);
    if (!res || epoch !== epochRef.current) return;
    if (res.ok ? res.userId !== userIdRef.current : res.signedOut) void refresh();
  }, [refresh]);

  // The countdown and activity work only with the vault unlocked
  React.useEffect(() => {
    if (status !== "unlocked") return;
    const sessionTimer = setInterval(() => void checkSession(), SESSION_CHECK_MS);
    const check = () => {
      const left = deadlineRef.current - Date.now();
      if (left <= 0) {
        lock();
        idleLock.current = true;
      } else setRemainingMs(left);
    };
    const onActivity = (e: Event) => {
      // Only real user activity: events sent by a script do not extend the unlock
      if (!e.isTrusted) return;
      // After sleep the click may come before the timer
      if (Date.now() >= deadlineRef.current) return check();
      deadlineRef.current = Date.now() + lockMsRef.current;
    };
    // On return to the tab the time is checked at once (timers may be paused in the background)
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      check();
      if (keyRef.current) void checkSession();
    };
    const id = setInterval(check, 1000);
    // scroll of scrolled containers does not bubble, so it is listened to in the capture phase
    for (const name of ACTIVITY_EVENTS)
      window.addEventListener(name, onActivity, name === "scroll" ? { passive: true, capture: true } : { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      clearInterval(id);
      clearInterval(sessionTimer);
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, onActivity, name === "scroll" ? { capture: true } : undefined);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [status, lock, checkSession]);

  const setup = React.useCallback(
    async (password: string): Promise<VaultResult> => {
      if (masterPasswordStrength(password) < MASTER_MIN_STRENGTH) return { ok: false, message: TOO_WEAK };
      if (!webCryptoAvailable()) return { ok: false, message: VAULT_ERROR };
      const epoch = epochRef.current;
      let message = VAULT_ERROR;
      try {
        if (!loadedRef.current) {
          const loaded = await refresh();
          if (epoch !== epochRef.current) return { ok: false, message: LOCKED };
          if (!loaded) return { ok: false, message: VAULT_ERROR };
        }
        const { material, key } = await createVaultMaterial(password);
        if (epoch !== epochRef.current) return { ok: false, message: LOCKED };
        const res = await createVault(material);
        if (epoch !== epochRef.current) return { ok: false, message: LOCKED };
        if (res.ok) {
          keyRef.current = key;
          generationRef.current = res.generation;
          setGeneration(res.generation);
          deadlineRef.current = Date.now() + lockMsRef.current;
          setRemainingMs(lockMsRef.current);
          setStatus("unlocked");
          // Reads created_at and updated_at (for a later password change); an error does not undo the created vault
          await refresh();
          return { ok: true };
        }
        message = res.message;
      } catch {}
      if (epoch !== epochRef.current) return { ok: false, message: LOCKED };
      // The vault may have been created in another tab, or only the answer was lost: then it must be unlocked, not
      // created
      await refresh();
      if (epoch !== epochRef.current) return { ok: false, message: LOCKED };
      if (materialRef.current) return { ok: false, reason: "exists", message: "Sejf już istnieje. Odblokuj go hasłem głównym." };
      return { ok: false, message };
    },
    [refresh],
  );

  // One attempt of the master password for unlocking, changing the password and the question on reveal. `attempt`
  // returns null for a wrong password. A failure counts only after a check against the current material from the
  // server, so a password changed on another device or a network error takes no attempts. Damaged material is a vault
  // error: crypto.ts returns null for it just as for a wrong password.
  const tryPassword = React.useCallback(
    async <T,>(attempt: (m: VaultMaterial) => Promise<T | null>): Promise<{ ok: true; result: T; updatedAt: string } | Failure> => {
      const epoch = epochRef.current;
      try {
        // No material, or it is damaged: the server may have repaired it already, so read it again
        if (!loadedRef.current || !vaultMaterialSchema.safeParse(materialRef.current).success) {
          const loaded = await refresh();
          if (epoch !== epochRef.current) return { ok: false, message: LOCKED };
          if (!loaded) return { ok: false, message: VAULT_ERROR };
        }
        let material = materialRef.current;
        let knownGeneration = generationRef.current;
        const accountId = userIdRef.current;
        if (!material || !accountId || !vaultMaterialSchema.safeParse(material).success) return { ok: false, message: VAULT_ERROR };

        const { until } = readAttempts(accountId);
        refreshAttempts();
        if (until !== null) {
          const s = Math.max(1, Math.ceil((until - Date.now()) / 1000));
          return {
            ok: false,
            reason: "blocked",
            message: `Za dużo błędnych prób. Spróbuj za ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}.`,
          };
        }

        let result = await attempt(material);
        if (epoch !== epochRef.current) return { ok: false, message: LOCKED };
        if (result === null) {
          const reloaded = await refresh();
          if (epoch !== epochRef.current) return { ok: false, message: LOCKED };
          const fresh = materialRef.current;
          if (!reloaded || !fresh || !vaultMaterialSchema.safeParse(fresh).success) return { ok: false, message: VAULT_ERROR };
          if (fresh.updated_at !== material.updated_at) {
            material = fresh;
            knownGeneration = generationRef.current;
            result = await attempt(material);
            if (epoch !== epochRef.current) return { ok: false, message: LOCKED };
          }
        }
        // A parallel refresh may have brought a vault created anew during the attempt: this result is not about it
        if (knownGeneration !== generationRef.current) return { ok: false, message: LOCKED };

        if (result === null) {
          const { left } = addFailure(accountId);
          refreshAttempts();
          // After a failure at most 4 attempts are left, so "Zostało 5 prób" never appears
          const remaining = left === 0 ? "Sejf zablokowany na 5 min." : left === 1 ? "Została 1 próba." : `Zostały ${left} próby.`;
          return { ok: false, reason: "wrong", message: `Nieprawidłowe hasło główne. ${remaining}` };
        }
        clearAttempts(accountId);
        refreshAttempts();
        return { ok: true, result, updatedAt: material.updated_at };
      } catch {
        return { ok: false, message: VAULT_ERROR };
      }
    },
    [refresh, refreshAttempts],
  );

  const unlock = React.useCallback(
    async (password: string): Promise<VaultResult> => {
      const epoch = epochRef.current;
      const res = await tryPassword((m) => unwrapDataKey(password, m));
      if (!res.ok) return res;
      if (epoch !== epochRef.current) return { ok: false, message: LOCKED };
      keyRef.current = res.result;
      deadlineRef.current = Date.now() + lockMsRef.current;
      setRemainingMs(lockMsRef.current);
      setStatus("unlocked");
      return { ok: true };
    },
    [tryPassword],
  );

  const encrypt = React.useCallback(async (text: string): Promise<SecretValue> => {
    const key = keyRef.current;
    const g = generationRef.current;
    if (!key || g === null) throw new Error(NOT_SAVED);
    return encryptSecret(key, text, g);
  }, []);

  const decrypt = React.useCallback(async (v: SecretValue): Promise<string | null> => {
    const key = keyRef.current;
    if (!key) return null;
    return decryptSecret(key, v);
  }, []);

  const saveDraft = React.useCallback(
    async (text: string | null): Promise<void> => {
      // Without the key the number stays as it is, because encryption started just before a lock still has to save its
      // draft
      if (text !== null && !keyRef.current) return;
      const requestId = ++draftRequestRef.current;
      if (text === null) {
        draft.current = null;
        return;
      }
      const accountId = userIdRef.current;
      const knownGeneration = generationRef.current;
      const v = await encrypt(text).catch(() => null);
      if (v && requestId === draftRequestRef.current && accountId === userIdRef.current && knownGeneration === generationRef.current) draft.current = v;
    },
    [encrypt],
  );

  const readDraft = React.useCallback(async (): Promise<string | null> => {
    const key = keyRef.current;
    const v = draft.current;
    if (!key || !v) return null;
    const text = await decryptSecret(key, v);
    // A newer draft, a save or a reset in the meantime
    if (draft.current !== v) return null;
    if (text === null) {
      draft.current = null;
      draftLostRef.current = true;
    }
    return text;
  }, []);

  const takeDraftLoss = React.useCallback((): boolean => {
    const lost = draftLostRef.current;
    draftLostRef.current = false;
    return lost;
  }, []);

  const changePassword = React.useCallback(
    async (oldPw: string, newPw: string): Promise<VaultResult> => {
      if (masterPasswordStrength(newPw) < MASTER_MIN_STRENGTH) return { ok: false, message: TOO_WEAK };
      const epoch = epochRef.current;
      const rewrapped = await tryPassword((m) => rewrapVault(oldPw, newPw, m));
      if (!rewrapped.ok) return rewrapped;
      if (epoch !== epochRef.current) return { ok: false, message: LOCKED };
      const knownGeneration = generationRef.current;
      const accountId = userIdRef.current;
      try {
        const res = await rewrapVaultAction(rewrapped.result, rewrapped.updatedAt);
        if (!res.ok) return { ok: false, message: epoch !== epochRef.current ? LOCKED : res.message };
        // The server has already saved the new password, so the material is stored even after a lock in the meantime;
        // otherwise trying again with the same passwords would give "Nieprawidłowe hasło główne.". The data key does
        // not change, so nothing is unlocked here. After a reset or an account change during the save the material
        // belongs to someone else and must not replace the current one.
        if (knownGeneration === generationRef.current && accountId === userIdRef.current)
          materialRef.current = { ...rewrapped.result, updated_at: res.updated_at };
        return { ok: true };
      } catch {
        return { ok: false, message: VAULT_ERROR };
      }
    },
    [tryPassword],
  );

  const reset = React.useCallback(async () => {
    try {
      const res = await resetVault();
      if (!res.ok) return { ok: false as const, message: res.message };
      // After a reset the old key is useless: clear it and go back to the state without a vault
      lock();
      channelRef.current?.postMessage("reset");
      draft.current = null;
      if (userIdRef.current) clearAttempts(userIdRef.current);
      refreshAttempts();
      materialRef.current = null;
      generationRef.current = null;
      setGeneration(null);
      setCreatedAt(null);
      setStatus("none");
      return { ok: true as const, cleared: res.cleared };
    } catch {
      return { ok: false as const, message: VAULT_ERROR };
    }
  }, [lock, refreshAttempts]);

  // Saving a secret was rejected because of another generation: lock and read the current vault
  const onStaleGeneration = React.useCallback(() => {
    // lock() raises the epoch, so a running unlock, setup or changePassword does not set the key
    lock();
    void refresh();
  }, [lock, refresh]);

  const saveSettings = React.useCallback(
    async (patch: Partial<VaultSettings>): Promise<VaultResult> => {
      const before = settings;
      const after = { ...before, ...patch };
      const apply = (s: VaultSettings) => {
        setSettings(s);
        lockMsRef.current = s.lockMin * 60_000;
        // The new time counts from now
        if (keyRef.current) deadlineRef.current = Date.now() + lockMsRef.current;
      };
      apply(after);
      const res = await saveVaultSettings(patch).catch(() => null);
      if (res?.ok) {
        channelRef.current?.postMessage("settings");
        return { ok: true };
      }
      apply(before);
      // With several changes at once the server is the truth
      void refresh();
      return { ok: false, message: res?.message ?? VAULT_ERROR };
    },
    [settings, refresh],
  );

  const confirmReveal = React.useCallback((): Promise<boolean> => {
    if (!keyRef.current) return Promise.resolve(false);
    if (!settings.askOnReveal) return Promise.resolve(true);
    answer(false);
    return new Promise((resolve) => {
      questionRef.current = { requestId: ++questionRequestRef.current, resolve };
      setQuestion(questionRef.current);
    });
  }, [settings.askOnReveal, answer]);

  const cancelReveal = React.useCallback(() => answer(false), [answer]);

  const verifyPassword = React.useCallback(
    async (password: string): Promise<VaultResult> => {
      const res = await tryPassword((m) => unwrapDataKey(password, m));
      return res.ok ? { ok: true } : res;
    },
    [tryPassword],
  );

  const value = React.useMemo<VaultState>(
    () => ({
      status,
      generation,
      createdAt,
      remainingMs,
      setup,
      unlock,
      lock: lockEverywhere,
      encrypt,
      decrypt,
      changePassword,
      reset,
      onStaleGeneration,
      settings,
      saveSettings,
      confirmReveal,
      cancelReveal,
      userId,
      attempts,
      loadFailed,
      retry,
      draft,
      saveDraft,
      readDraft,
      takeDraftLoss,
      idleLock,
    }),
    [status, generation, createdAt, remainingMs, setup, unlock, lockEverywhere, encrypt, decrypt, changePassword, reset, onStaleGeneration, settings, saveSettings, confirmReveal, cancelReveal, userId, attempts, loadFailed, retry, saveDraft, readDraft, takeDraftLoss],
  );

  return (
    <VaultContext.Provider value={value}>
      {children}
      {question && (
        <VaultConfirmDialog
          // Every question is a new dialog: without the typed password and the error of the previous one
          key={question.requestId}
          verify={verifyPassword}
          // A late check from a cancelled question must not answer the next one
          onDone={(ok) => {
            if (questionRef.current === question) answer(ok);
          }}
        />
      )}
    </VaultContext.Provider>
  );
}
