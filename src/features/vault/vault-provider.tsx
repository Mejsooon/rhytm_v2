"use client";

import * as React from "react";

import { createVault, resetVault, rewrapVault as rewrapVaultAction, saveVaultSettings } from "./actions";
import { addFailure, clearAttempts, MAX_TRIES, readAttempts, type Attempts } from "./attempts";
import { getVault } from "./get-vault";
import { vaultMaterialSchema } from "./schemas";
import { DOMYSLNE_USTAWIENIA, type VaultSettings } from "./settings";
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

// reason tylko przy haśle głównym: „wrong” = złe hasło (próba policzona), „blocked” = 5 minut przerwy po błędnych próbach;
// „exists” tylko przy tworzeniu = sejf już jest i czeka na odblokowanie; brak reason = każdy inny błąd (sieć, sejf zablokowany w trakcie)
type Porazka = { ok: false; message: string; reason?: "wrong" | "blocked" | "exists" };
export type Wynik = { ok: true } | Porazka;

export type VaultState = {
  status: "ladowanie" | "brak" | "zablokowany" | "odblokowany" | "nieobslugiwany";
  generation: number | null;
  createdAt: string | null;
  remainingMs: number;
  setup(password: string): Promise<Wynik>;
  unlock(password: string): Promise<Wynik>;
  lock(): void;
  encrypt(text: string): Promise<SecretValue>;
  decrypt(v: SecretValue): Promise<string | null>;
  changePassword(oldPw: string, newPw: string): Promise<Wynik>;
  reset(): Promise<{ ok: true; cleared: number } | { ok: false; message: string }>;
  onStaleGeneration(): void;
  settings: VaultSettings;
  saveSettings(patch: Partial<VaultSettings>): Promise<Wynik>;
  // Przy włączonym „Pytaj o hasło przy podglądzie” otwiera okno; false = anulowano albo sejf się zablokował
  confirmReveal(): Promise<boolean>;
  // Zamyka to okno jak „Anuluj”; leży nad trasą, więc ekran woła to przy wyjściu, żeby wpisane hasło główne nie zostało
  cancelReveal(): void;
  userId: string | null;
  attempts: Attempts;
  // Pierwsze wczytanie się nie udało (status zostaje „ladowanie”)
  loadFailed: boolean;
  retry(): void;
  // Szkic okna hasła, tylko zaszyfrowany kluczem sejfu; przeżywa blokadę, znika po resecie i zmianie konta
  draft: React.RefObject<SecretValue | null>;
  // Szyfruje i zapamiętuje szkic, zostaje najnowszy; null = szkic niepotrzebny (zapis albo odrzucenie)
  saveDraft(text: string | null): Promise<void>;
  // Jawny szkic; null = nie ma go, sejf jest zamknięty albo szkic był nieczytelny i właśnie zniknął
  readDraft(): Promise<string | null>;
  // Raz true, gdy szkic przepadł bez zapisu i odrzucenia: sejf założono od nowa w innej karcie albo szkicu nie da się odczytać
  takeDraftLoss(): boolean;
  // Czy ostatnia blokada przyszła sama po bezczynności (a nie z przycisku albo zmiany sejfu gdzie indziej)
  idleLock: React.RefObject<boolean>;
};

// Karty tej samej przeglądarki: „lock” = zablokowano przyciskiem, „reset” = sejf usunięty. Klucz nigdy tędy nie idzie.
const KANAL = "rhytm-sejf";

const AKTYWNOSC = ["pointerdown", "keydown", "touchstart", "wheel", "scroll"] as const;
const NIE_ZAPISANO = "Nie zapisano. Sejf musi być odblokowany.";
const BLAD_SEJFU = "Nie udało się połączyć z sejfem. Spróbuj ponownie.";
const ZABLOKOWANO = "Sejf został zablokowany. Spróbuj ponownie.";
const ZA_SLABE = "Hasło główne jest za słabe. Wymagane co najmniej „Mocne”.";

const VaultContext = React.createContext<VaultState | null>(null);

export function useVault(): VaultState {
  const ctx = React.useContext(VaultContext);
  if (!ctx) throw new Error("useVault wymaga VaultProvider");
  return ctx;
}

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = React.useState<VaultState["status"]>("ladowanie");
  const [generation, setGeneration] = React.useState<number | null>(null);
  const [createdAt, setCreatedAt] = React.useState<string | null>(null);
  const [remainingMs, setRemainingMs] = React.useState(0);
  const [userId, setUserId] = React.useState<string | null>(null);
  const userIdRef = React.useRef<string | null>(null);
  const [attempts, setAttempts] = React.useState<Attempts>({ left: MAX_TRIES, until: null });
  const [loadFailed, setLoadFailed] = React.useState(false);
  const draft = React.useRef<SecretValue | null>(null);
  const nrSzkicuRef = React.useRef(0);
  const szkicPrzepadlRef = React.useRef(false);
  const idleLock = React.useRef(false);
  const [settings, setSettings] = React.useState<VaultSettings>(DOMYSLNE_USTAWIENIA);
  // Czas blokady w ref, bo czytają go callbacki i nasłuch aktywności
  const blokadaMsRef = React.useRef(DOMYSLNE_USTAWIENIA.lockMin * 60_000);
  // Trwające pytanie o hasło przy podglądzie (null = okno zamknięte)
  const [pytanie, setPytanie] = React.useState<{ nr: number; resolve: (ok: boolean) => void } | null>(null);
  const pytanieRef = React.useRef<typeof pytanie>(null);
  const nrPytaniaRef = React.useRef(0);
  const odpowiedz = React.useCallback((ok: boolean) => {
    pytanieRef.current?.resolve(ok);
    pytanieRef.current = null;
    setPytanie(null);
  }, []);

  // Klucz danych (nieeksportowalny CryptoKey) tylko w pamięci, nigdy w stanie Reacta ani w magazynie przeglądarki
  const keyRef = React.useRef<CryptoKey | null>(null);
  const generationRef = React.useRef<number | null>(null);
  // Materiał z serwera (owinięty klucz) wraz z updated_at do optymistycznej zmiany hasła
  const materialRef = React.useRef<(VaultMaterial & { updated_at: string }) | null>(null);
  const deadlineRef = React.useRef(0);
  // Epoka rośnie przy każdej blokadzie/resecie/odmontowaniu: wolne operacje async z starą epoką nie mogą ustawić klucza
  const epokaRef = React.useRef(0);
  // Czy pierwsze getVault się udało (przy błędzie sieci status zostaje „ladowanie”)
  const zaladowanoRef = React.useRef(false);

  // Blokada: czyści referencję do klucza i zatrzymuje odliczanie
  const lock = React.useCallback(() => {
    epokaRef.current += 1;
    keyRef.current = null;
    idleLock.current = false;
    deadlineRef.current = 0;
    setRemainingMs(0);
    setStatus((s) => (s === "odblokowany" ? "zablokowany" : s));
    odpowiedz(false);
  }, [odpowiedz]);

  // Przycisk blokuje sejf także w pozostałych kartach; sama bezczynność nie, bo w innej karcie ktoś może właśnie pracować
  const kanalRef = React.useRef<BroadcastChannel | null>(null);
  const zablokujWszedzie = React.useCallback(() => {
    lock();
    kanalRef.current?.postMessage("lock");
  }, [lock]);

  // Stan licznika dla ekranu; ten sam obiekt, gdy nic się nie zmieniło
  const odswiezProby = React.useCallback(() => {
    if (!userIdRef.current) return;
    const nowe = readAttempts(userIdRef.current);
    setAttempts((a) => (a.left === nowe.left && a.until === nowe.until ? a : nowe));
  }, []);

  // Inna karta zapisała błąd albo wyzerowała licznik
  React.useEffect(() => {
    window.addEventListener("storage", odswiezProby);
    return () => window.removeEventListener("storage", odswiezProby);
  }, [odswiezProby]);

  // Koniec 5 minut; co sekundę zamiast jednego timera, bo ten gubi się po uśpieniu komputera i zmianie zegara
  React.useEffect(() => {
    if (attempts.until === null) return;
    const id = setInterval(odswiezProby, 1000);
    return () => clearInterval(id);
  }, [attempts.until, odswiezProby]);

  // Pobiera sejf z serwera i uzgadnia z nim materiał, generację i status.
  // Odrzuca odpowiedź, jeśli w międzyczasie zmieniła się epoka; zmiana generacji lub brak sejfu czyści klucz.
  const odswiez = React.useCallback(async (): Promise<boolean> => {
    const epoka = epokaRef.current;
    const res = await getVault().catch(() => null);
    if (epoka !== epokaRef.current) return false;
    if (!res?.ok) {
      // Wylogowanie w innej karcie: klucz znika od razu, a odświeżenie prowadzi na logowanie. Przy pierwszym odczycie
      // karta jest świeżo wczytana, więc odświeżanie mogłoby się zapętlić.
      if (res?.signedOut && zaladowanoRef.current) {
        lock();
        window.location.reload();
      }
      if (!zaladowanoRef.current) setLoadFailed(true);
      return false;
    }
    zaladowanoRef.current = true;
    setLoadFailed(false);
    if (res.settings) {
      setSettings(res.settings);
      blokadaMsRef.current = res.settings.lockMin * 60_000;
    }

    // Inne konto (logowanie w drugiej karcie) może mieć ten sam numer generacji, więc sprawdzamy je osobno;
    // blokuje też bez klucza, żeby unieważnić próbę odblokowania poprzedniego konta
    const inneKonto = userIdRef.current !== null && userIdRef.current !== res.userId;
    const innyKlucz = generationRef.current !== null && generationRef.current !== (res.vault?.generation ?? null);
    // Innemu kontu nie mówimy o szkicu poprzedniego
    if (inneKonto) szkicPrzepadlRef.current = false;
    else if (innyKlucz && draft.current) szkicPrzepadlRef.current = true;
    if (inneKonto || innyKlucz) draft.current = null;
    if (inneKonto || (innyKlucz && keyRef.current)) lock();
    userIdRef.current = res.userId;
    setUserId(res.userId);
    odswiezProby();
    if (!res.vault) {
      materialRef.current = null;
      generationRef.current = null;
      setGeneration(null);
      setCreatedAt(null);
      setStatus("brak");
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
    setStatus(keyRef.current ? "odblokowany" : "zablokowany");
    return true;
  }, [lock, odswiezProby]);

  const retry = React.useCallback(() => {
    setLoadFailed(false);
    void odswiez();
  }, [odswiez]);

  // Start: bez WebCrypto sejf jest nieobsługiwany, inaczej wczytujemy materiał
  React.useEffect(() => {
    // Status ustawiamy po mikrozadaniu, nie synchronicznie w ciele efektu
    void Promise.resolve().then(() => {
      if (!webCryptoAvailable()) setStatus("nieobslugiwany");
      else return odswiez();
    });
    return () => {
      // Odmontowanie providera też zwalnia klucz i unieważnia trwające operacje
      epokaRef.current += 1;
      keyRef.current = null;
      draft.current = null;
    };
  }, [odswiez]);

  React.useEffect(() => {
    // Blokada unieważnia trwający odczyt sejfu, więc pierwszy trzeba zacząć od nowa, inaczej karta zostałaby na „Wczytywanie…”
    const zablokuj = () => {
      lock();
      if (!zaladowanoRef.current && webCryptoAvailable()) void odswiez();
    };
    // Przeglądarka może zachować opuszczoną stronę w pamięci i oddać ją po „wstecz” razem z kluczem
    const naUkrycie = (e: PageTransitionEvent) => {
      if (e.persisted) zablokuj();
    };
    window.addEventListener("pagehide", naUkrycie);
    const kanal = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(KANAL);
    kanalRef.current = kanal;
    if (kanal)
      kanal.onmessage = (e: MessageEvent) => {
        if (e.data !== "reset") return zablokuj();
        // Z niezapisanym hasłem na ekranie czekamy, aż użytkownik je skopiuje: stary klucz i tak niczego już nie otworzy,
        // a zapis odrzuci serwer i dopiero wtedy okno zamknie sejf (onStaleGeneration)
        if (keyRef.current && draft.current) return;
        lock();
        void odswiez();
      };
    return () => {
      window.removeEventListener("pagehide", naUkrycie);
      kanalRef.current = null;
      kanal?.close();
    };
  }, [lock, odswiez]);

  // Odliczanie i aktywność działają tylko przy odblokowanym sejfie
  React.useEffect(() => {
    if (status !== "odblokowany") return;
    const sprawdz = () => {
      const zostalo = deadlineRef.current - Date.now();
      if (zostalo <= 0) {
        lock();
        idleLock.current = true;
      } else setRemainingMs(zostalo);
    };
    const naAktywnosc = (e: Event) => {
      // Tylko prawdziwa aktywność użytkownika: zdarzenia wysłane skryptem nie przedłużają odblokowania
      if (!e.isTrusted) return;
      deadlineRef.current = Date.now() + blokadaMsRef.current;
    };
    // Po powrocie na kartę sprawdzamy czas od razu (w tle timery bywają wstrzymane)
    const naWidocznosc = () => {
      if (document.visibilityState === "visible") sprawdz();
    };
    const id = setInterval(sprawdz, 1000);
    // scroll przewijanych kontenerów nie bąbelkuje, więc nasłuchujemy w fazie przechwytywania
    for (const nazwa of AKTYWNOSC)
      window.addEventListener(nazwa, naAktywnosc, nazwa === "scroll" ? { passive: true, capture: true } : { passive: true });
    document.addEventListener("visibilitychange", naWidocznosc);
    return () => {
      clearInterval(id);
      for (const nazwa of AKTYWNOSC) window.removeEventListener(nazwa, naAktywnosc, nazwa === "scroll" ? { capture: true } : undefined);
      document.removeEventListener("visibilitychange", naWidocznosc);
    };
  }, [status, lock]);

  const setup = React.useCallback(
    async (password: string): Promise<Wynik> => {
      if (masterPasswordStrength(password) < MASTER_MIN_STRENGTH) return { ok: false, message: ZA_SLABE };
      if (!webCryptoAvailable()) return { ok: false, message: BLAD_SEJFU };
      const epoka = epokaRef.current;
      let blad = BLAD_SEJFU;
      try {
        if (!zaladowanoRef.current) {
          const zaladowano = await odswiez();
          if (epoka !== epokaRef.current) return { ok: false, message: ZABLOKOWANO };
          if (!zaladowano) return { ok: false, message: BLAD_SEJFU };
        }
        const { material, key } = await createVaultMaterial(password);
        if (epoka !== epokaRef.current) return { ok: false, message: ZABLOKOWANO };
        const res = await createVault(material);
        if (epoka !== epokaRef.current) return { ok: false, message: ZABLOKOWANO };
        if (res.ok) {
          keyRef.current = key;
          generationRef.current = res.generation;
          setGeneration(res.generation);
          deadlineRef.current = Date.now() + blokadaMsRef.current;
          setRemainingMs(blokadaMsRef.current);
          setStatus("odblokowany");
          // Doczytujemy created_at i updated_at (do późniejszej zmiany hasła); błąd nie cofa założonego sejfu
          await odswiez();
          return { ok: true };
        }
        blad = res.message;
      } catch {}
      if (epoka !== epokaRef.current) return { ok: false, message: ZABLOKOWANO };
      // Sejf mógł powstać w innej karcie albo zginęła sama odpowiedź: wtedy trzeba go odblokować, a nie tworzyć
      await odswiez();
      if (epoka !== epokaRef.current) return { ok: false, message: ZABLOKOWANO };
      if (materialRef.current) return { ok: false, reason: "exists", message: "Sejf już istnieje. Odblokuj go hasłem głównym." };
      return { ok: false, message: blad };
    },
    [odswiez],
  );

  // Jedna próba hasła głównego dla odblokowania, zmiany hasła i pytania przy podglądzie. `proba` zwraca null przy złym haśle.
  // Błąd liczy się dopiero po sprawdzeniu z aktualnym materiałem z serwera, więc hasło zmienione na innym
  // urządzeniu ani błąd sieci nie zabierają prób.
  // Uszkodzony materiał to błąd sejfu: crypto.ts zwraca dla niego null tak samo jak dla złego hasła.
  const sprobuj = React.useCallback(
    async <T,>(proba: (m: VaultMaterial) => Promise<T | null>): Promise<{ ok: true; wynik: T; updatedAt: string } | Porazka> => {
      const epoka = epokaRef.current;
      try {
        // Brak materiału albo uszkodzony: serwer mógł go już naprawić, więc doczytujemy
        if (!zaladowanoRef.current || !vaultMaterialSchema.safeParse(materialRef.current).success) {
          const zaladowano = await odswiez();
          if (epoka !== epokaRef.current) return { ok: false, message: ZABLOKOWANO };
          if (!zaladowano) return { ok: false, message: BLAD_SEJFU };
        }
        let material = materialRef.current;
        let generacja = generationRef.current;
        const konto = userIdRef.current;
        if (!material || !konto || !vaultMaterialSchema.safeParse(material).success) return { ok: false, message: BLAD_SEJFU };

        const { until } = readAttempts(konto);
        odswiezProby();
        if (until !== null) {
          const s = Math.max(1, Math.ceil((until - Date.now()) / 1000));
          return {
            ok: false,
            reason: "blocked",
            message: `Za dużo błędnych prób. Spróbuj za ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}.`,
          };
        }

        let wynik = await proba(material);
        if (epoka !== epokaRef.current) return { ok: false, message: ZABLOKOWANO };
        if (wynik === null) {
          const doczytano = await odswiez();
          if (epoka !== epokaRef.current) return { ok: false, message: ZABLOKOWANO };
          const swiezy = materialRef.current;
          if (!doczytano || !swiezy || !vaultMaterialSchema.safeParse(swiezy).success) return { ok: false, message: BLAD_SEJFU };
          if (swiezy.updated_at !== material.updated_at) {
            material = swiezy;
            generacja = generationRef.current;
            wynik = await proba(material);
            if (epoka !== epokaRef.current) return { ok: false, message: ZABLOKOWANO };
          }
        }
        // Równoległe odświeżenie mogło w trakcie próby przynieść sejf założony od nowa: ten wynik go nie dotyczy
        if (generacja !== generationRef.current) return { ok: false, message: ZABLOKOWANO };

        if (wynik === null) {
          const { left } = addFailure(konto);
          odswiezProby();
          // Po błędzie zostają najwyżej 4 próby, więc „Zostało 5 prób” nie występuje
          const ile = left === 0 ? "Sejf zablokowany na 5 min." : left === 1 ? "Została 1 próba." : `Zostały ${left} próby.`;
          return { ok: false, reason: "wrong", message: `Nieprawidłowe hasło główne. ${ile}` };
        }
        clearAttempts(konto);
        odswiezProby();
        return { ok: true, wynik, updatedAt: material.updated_at };
      } catch {
        return { ok: false, message: BLAD_SEJFU };
      }
    },
    [odswiez, odswiezProby],
  );

  const unlock = React.useCallback(
    async (password: string): Promise<Wynik> => {
      const epoka = epokaRef.current;
      const res = await sprobuj((m) => unwrapDataKey(password, m));
      if (!res.ok) return res;
      if (epoka !== epokaRef.current) return { ok: false, message: ZABLOKOWANO };
      keyRef.current = res.wynik;
      deadlineRef.current = Date.now() + blokadaMsRef.current;
      setRemainingMs(blokadaMsRef.current);
      setStatus("odblokowany");
      return { ok: true };
    },
    [sprobuj],
  );

  const encrypt = React.useCallback(async (text: string): Promise<SecretValue> => {
    const key = keyRef.current;
    const g = generationRef.current;
    if (!key || g === null) throw new Error(NIE_ZAPISANO);
    return encryptSecret(key, text, g);
  }, []);

  const decrypt = React.useCallback(async (v: SecretValue): Promise<string | null> => {
    const key = keyRef.current;
    if (!key) return null;
    return decryptSecret(key, v);
  }, []);

  const saveDraft = React.useCallback(
    async (text: string | null): Promise<void> => {
      // Bez klucza nie ruszamy numeru, bo szyfrowanie zaczęte tuż przed blokadą ma jeszcze zapisać swój szkic
      if (text !== null && !keyRef.current) return;
      const nr = ++nrSzkicuRef.current;
      if (text === null) {
        draft.current = null;
        return;
      }
      const konto = userIdRef.current;
      const generacja = generationRef.current;
      const v = await encrypt(text).catch(() => null);
      if (v && nr === nrSzkicuRef.current && konto === userIdRef.current && generacja === generationRef.current) draft.current = v;
    },
    [encrypt],
  );

  const readDraft = React.useCallback(async (): Promise<string | null> => {
    const key = keyRef.current;
    const v = draft.current;
    if (!key || !v) return null;
    const tekst = await decryptSecret(key, v);
    // W międzyczasie nowszy szkic, zapis albo reset
    if (draft.current !== v) return null;
    if (tekst === null) {
      draft.current = null;
      szkicPrzepadlRef.current = true;
    }
    return tekst;
  }, []);

  const takeDraftLoss = React.useCallback((): boolean => {
    const przepadl = szkicPrzepadlRef.current;
    szkicPrzepadlRef.current = false;
    return przepadl;
  }, []);

  const changePassword = React.useCallback(
    async (oldPw: string, newPw: string): Promise<Wynik> => {
      if (masterPasswordStrength(newPw) < MASTER_MIN_STRENGTH) return { ok: false, message: ZA_SLABE };
      const epoka = epokaRef.current;
      const stare = await sprobuj((m) => rewrapVault(oldPw, newPw, m));
      if (!stare.ok) return stare;
      if (epoka !== epokaRef.current) return { ok: false, message: ZABLOKOWANO };
      const generacja = generationRef.current;
      const konto = userIdRef.current;
      try {
        const res = await rewrapVaultAction(stare.wynik, stare.updatedAt);
        if (!res.ok) return { ok: false, message: epoka !== epokaRef.current ? ZABLOKOWANO : res.message };
        // Serwer już zapisał nowe hasło — materiał zapisujemy także po blokadzie w trakcie,
        // inaczej ponowna próba z tymi samymi hasłami zwróciłaby „Nieprawidłowe hasło główne.”.
        // Klucz danych się nie zmienia, więc niczego tu nie odblokowujemy. Po resecie albo zmianie konta
        // w trakcie zapisu materiał jest już cudzy i nie może zastąpić aktualnego.
        if (generacja === generationRef.current && konto === userIdRef.current)
          materialRef.current = { ...stare.wynik, updated_at: res.updated_at };
        return { ok: true };
      } catch {
        return { ok: false, message: BLAD_SEJFU };
      }
    },
    [sprobuj],
  );

  const reset = React.useCallback(async () => {
    try {
      const res = await resetVault();
      if (!res.ok) return { ok: false as const, message: res.message };
      // Po resecie stary klucz jest bezużyteczny: czyścimy go i wracamy do stanu „brak sejfu”
      lock();
      kanalRef.current?.postMessage("reset");
      draft.current = null;
      if (userIdRef.current) clearAttempts(userIdRef.current);
      odswiezProby();
      materialRef.current = null;
      generationRef.current = null;
      setGeneration(null);
      setCreatedAt(null);
      setStatus("brak");
      return { ok: true as const, cleared: res.cleared };
    } catch {
      return { ok: false as const, message: BLAD_SEJFU };
    }
  }, [lock, odswiezProby]);

  // Zapis Sekretu odrzucony z powodu innej generacji: blokujemy i doczytujemy aktualny sejf
  const onStaleGeneration = React.useCallback(() => {
    // lock() podbija epokę, więc trwające unlock/setup/changePassword nie ustawią klucza
    lock();
    void odswiez();
  }, [lock, odswiez]);

  const saveSettings = React.useCallback(
    async (patch: Partial<VaultSettings>): Promise<Wynik> => {
      const przed = settings;
      const po = { ...przed, ...patch };
      const ustaw = (s: VaultSettings) => {
        setSettings(s);
        blokadaMsRef.current = s.lockMin * 60_000;
        // Nowy czas liczy się od teraz
        if (keyRef.current) deadlineRef.current = Date.now() + blokadaMsRef.current;
      };
      ustaw(po);
      const res = await saveVaultSettings(patch).catch(() => null);
      if (res?.ok) return { ok: true };
      ustaw(przed);
      // Przy kilku zmianach naraz prawdą jest serwer
      void odswiez();
      return { ok: false, message: res?.message ?? BLAD_SEJFU };
    },
    [settings, odswiez],
  );

  const confirmReveal = React.useCallback((): Promise<boolean> => {
    if (!keyRef.current) return Promise.resolve(false);
    if (!settings.askOnReveal) return Promise.resolve(true);
    odpowiedz(false);
    return new Promise((resolve) => {
      pytanieRef.current = { nr: ++nrPytaniaRef.current, resolve };
      setPytanie(pytanieRef.current);
    });
  }, [settings.askOnReveal, odpowiedz]);

  const cancelReveal = React.useCallback(() => odpowiedz(false), [odpowiedz]);

  const sprawdzHaslo = React.useCallback(
    async (password: string): Promise<Wynik> => {
      const res = await sprobuj((m) => unwrapDataKey(password, m));
      return res.ok ? { ok: true } : res;
    },
    [sprobuj],
  );

  const value = React.useMemo<VaultState>(
    () => ({
      status,
      generation,
      createdAt,
      remainingMs,
      setup,
      unlock,
      lock: zablokujWszedzie,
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
    [status, generation, createdAt, remainingMs, setup, unlock, zablokujWszedzie, encrypt, decrypt, changePassword, reset, onStaleGeneration, settings, saveSettings, confirmReveal, cancelReveal, userId, attempts, loadFailed, retry, saveDraft, readDraft, takeDraftLoss],
  );

  return (
    <VaultContext.Provider value={value}>
      {children}
      {pytanie && (
        <VaultConfirmDialog
          // Każde pytanie to nowe okno: bez wpisanego hasła i błędu z poprzedniego
          key={pytanie.nr}
          verify={sprawdzHaslo}
          // Spóźnione sprawdzenie z anulowanego pytania nie może odpowiedzieć na następne
          onDone={(ok) => {
            if (pytanieRef.current === pytanie) odpowiedz(ok);
          }}
        />
      )}
    </VaultContext.Provider>
  );
}
