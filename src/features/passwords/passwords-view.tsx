"use client";

// Ekran „Hasła / sejf” (CMPasswords): raport bezpieczeństwa, tabela wpisów i szczegóły wybranego.
// Korzeń i stan ekranu przeżywają blokadę, ale serwisy, loginy i adresy są w DOM tylko przy otwartym sejfie.
import { startTransition, useEffect, useEffectEvent, useLayoutEffect, useMemo, useOptimistic, useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { MoneyReadouts } from "@/features/money/readouts";
import { deleteRow, restoreRow } from "@/features/pages/actions";
import { BLAD_ZAPISU } from "@/features/sport/sport-dialog";
import { czasBlokady } from "@/features/vault/settings";
import { useSecretClipboard } from "@/features/vault/use-secret-clipboard";
import { VaultBanner } from "@/features/vault/vault-banner";
import { useVault } from "@/features/vault/vault-provider";
import { VaultSetup } from "@/features/vault/vault-setup";
import { VaultUnlockCard } from "@/features/vault/vault-unlock-card";
import { cn } from "@/lib/utils";
import { logAccess } from "./access-log";
import { analyze, createFingerprint, type Fingerprint } from "./analysis";
import { CategoriesDialog } from "./categories-dialog";
import { EntriesTable, type Filter } from "./entries-table";
import { EntryDetails } from "./entry-details";
import { generatePassword } from "./generator";
import { filterEntries, newEntryCategory, readouts, type Check, type Entry, type PasswordsData } from "./model";
import { GENERATOR, PasswordDialog, type PasswordForm, type Stored, type Zapisany } from "./password-dialog";
import { useEntryToast } from "./use-entry-toast";
import { VaultBackdrop } from "./vault-backdrop";
import { VaultBar } from "./vault-bar";

const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const BEZ_FILTRA: Filter = { tab: null, issue: null, q: "" };
const BEZ_WYNIKOW: Record<string, Check> = {};

type Okno =
  | { kind: "password"; entry: Entry | null; stored: Stored; initial: PasswordForm; version: string | null; reveal: boolean; asks: boolean; notice?: string }
  | { kind: "categories" };

// Poza komponentem: React pamięta ostatni reducer, a strzałka z renderu trzymałaby jawne hasło z `okno`
const dopisz = (l: Zapisany[], z: Zapisany) => [...l, z];

export function PasswordsView({ data: zSerwera }: { data: PasswordsData }) {
  const router = useRouter();
  const komunikat = useEntryToast();
  const copy = useSecretClipboard((tekst) => komunikat(tekst, "Skopiowano"));
  const vault = useVault();
  const { status, decrypt, userId, cancelReveal } = vault;
  const odblokowany = status === "odblokowany";

  // Wpisy zapisane w tym oknie, zanim przyjdą z serwera: bez nich „Edytuj” tuż po zapisie brałby starą wersję.
  // Kolejne zapisy tego samego wpisu łączą się po wersjach, a inna wersja z serwera wygrywa.
  // Reducer, bo `dopiszZapisany` trafia do „Cofnij” w komunikacie: to stała funkcja Reacta, a nie strzałka z renderu z jawnym `okno`.
  const [zapisane, dopiszZapisany] = useReducer(dopisz, []);
  const aktualne = useMemo(
    () => (zapisane.length === 0 ? zSerwera.entries : zSerwera.entries.map((e) => zapisane.reduce((w, z) => (z.entry.id === w.id && z.stara === w.version ? z.entry : w), e))),
    [zapisane, zSerwera.entries],
  );
  // Usuwany wpis znika od razu i wraca, gdy zapis się nie uda
  const [entries, usun] = useOptimistic(aktualne, (lista, id: string) => lista.filter((e) => e.id !== id));
  const data: PasswordsData = { ...zSerwera, entries };

  const [filtr, setFiltr] = useState(BEZ_FILTRA);
  const [wybrany, setWybrany] = useState<string | null>(() => filterEntries(zSerwera.entries, BEZ_WYNIKOW, zSerwera.today, BEZ_FILTRA)[0]?.id ?? null);
  const [okno, setOkno] = useState<Okno | null>(null);
  const [wersjaHistorii, setWersjaHistorii] = useState(0);
  // Wyniki pasują tylko do tych wpisów, z których powstały; odciski porównuje się funkcją `print` z tej samej analizy
  // wynik null = analiza się nie udała
  const [analiza, setAnaliza] = useState<{ entries: Entry[]; wynik: { checks: Record<string, Check>; print: Fingerprint } | null } | null>(null);
  const [podejscie, setPodejscie] = useState(0);

  // Blokada kasuje wyniki; odblokowanie też, bo analiza przerwana blokadą mogła jeszcze zdążyć zapisać swoje
  const [poprzedni, setPoprzedni] = useState(status);
  if (poprzedni !== status) {
    setPoprzedni(status);
    setAnaliza(null);
    setOkno(null);
  }
  // Sejf zamknięty na oczach: po odblokowaniu szkic wraca bez drugiego pytania o hasło główne
  const zamkniety = useRef(false);
  // Sejf był otwarty na tym ekranie: o blokadzie z innego miejsca nie mówimy po powrocie
  const otwarty = useRef(false);
  // Opuszczona trasa zostaje w <Activity> ze stanem, więc okno zamykamy sami
  useLayoutEffect(
    () => () => {
      setOkno(null);
      zamkniety.current = false;
      otwarty.current = false;
      cancelReveal();
    },
    [cancelReveal],
  );
  // Nowy numer porzuca otwieranie okna w toku: blokada, wyjście z ekranu albo kolejne kliknięcie
  const otwarcie = useRef(0);
  useLayoutEffect(
    () => () => {
      otwarcie.current += 1;
    },
    [status],
  );
  // Zapisy okna hasła w toku, także gdy okno już zniknęło
  const zapisy = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    if (!odblokowany) return;
    let aktualna = true;
    void (async () => {
      const print = await createFingerprint();
      const checks = await analyze(aktualne, decrypt, print);
      if (aktualna) setAnaliza({ entries: aktualne, wynik: { checks, print } });
    })().catch(() => {
      // Bez treści błędu, bo mogłaby zawierać dane wpisu
      if (aktualna) setAnaliza({ entries: aktualne, wynik: null });
    });
    return () => {
      aktualna = false;
    };
  }, [odblokowany, aktualne, decrypt, podejscie]);
  const aktualna = analiza?.entries === aktualne ? analiza : null;
  const checks = aktualna?.wynik?.checks ?? BEZ_WYNIKOW;
  const nieudana = aktualna !== null && aktualna.wynik === null;

  // Wybór i wpisy widziane po await, okno sprzed blokady
  const teraz = useRef({ wybrany, entries, okno });
  // Przed odświeżeniem `teraz`, bo blokada zdążyła już zamknąć okno
  const poZmianieStanu = useEffectEvent(() => {
    zglosUtrate();
    if (status === "odblokowany") {
      const pytaj = !zamkniety.current;
      zamkniety.current = false;
      otwarty.current = true;
      if (vault.draft.current) void przywroc(pytaj);
      return;
    }
    zamkniety.current = true;
    const naOczach = otwarty.current;
    otwarty.current = false;
    if (status !== "zablokowany") return;
    if (teraz.current.okno?.kind === "password" && vault.draft.current) toast("Sejf się zablokował. Okno wróci po odblokowaniu.");
    else if (naOczach && vault.idleLock.current) toast(`Sejf zablokowany po ${czasBlokady(vault.settings.lockMin)} bezczynności`);
  });
  useEffect(() => poZmianieStanu(), [status]);
  useEffect(() => {
    teraz.current = { wybrany, entries, okno };
  });

  function zapiszZdarzenie(e: Entry, kind: "revealed" | "copied") {
    if (!userId) return;
    logAccess(userId, e.id, kind);
    setWersjaHistorii((n) => n + 1);
  }

  async function kopiujHaslo(e: Entry) {
    const { password } = e;
    if (!password || password === "broken") return;
    // Wpis z chwili kliknięcia: gdy w trakcie zmieni się wybór albo sam wpis, nic nie trafia do schowka
    const przy = teraz.current.wybrany;
    const tenSam = () => teraz.current.wybrany === przy && teraz.current.entries.some((x) => x.id === e.id && x.version === e.version);
    if (!(await vault.confirmReveal())) return;
    const skopiowano = await copy(
      async () => {
        const tekst = await decrypt(password);
        if (!tenSam()) return null;
        if (tekst === null) throw new Error("nieczytelne");
        return tekst;
      },
      e.service ? `hasło do ${e.service}` : "hasło",
    );
    if (skopiowano) zapiszZdarzenie(e, "copied");
  }

  function usunWpis(e: Entry) {
    startTransition(async () => {
      usun(e.id);
      const w = await deleteRow(e.id, e.version).catch(() => null);
      if (w?.ok) {
        setWybrany((id) => (id === e.id ? null : id));
        komunikat(`Usunięto „${e.service || "Bez nazwy"}” z sejfu`, "Usunięto wpis z sejfu", () => restoreRow(e.id, w.updatedAt));
      } else {
        toast.error(w?.message ?? BLAD_ZAPISU);
      }
      // Jeszcze w trakcie przejścia, więc nowe dane wchodzą razem ze zdjęciem zmiany optymistycznej
      router.refresh();
    });
  }

  async function odczytaj(e: Entry): Promise<Stored> {
    const tekst = async (v: Entry["password"]) => (v === null ? "" : v === "broken" ? null : await decrypt(v).catch(() => null));
    const [password, note] = await Promise.all([tekst(e.password), tekst(e.note)]);
    return { password, note };
  }

  function zglosUtrate() {
    if (vault.takeDraftLoss()) toast.error("Sejf założono od nowa w innej karcie. Niezapisanego hasła nie da się odzyskać.");
  }

  // Niezapisane okno po blokadzie albo powrocie na ekran. Anulowane pytanie o hasło główne zostawia szkic. true = okno otwarte.
  async function przywroc(pytaj: boolean): Promise<boolean> {
    const nr = ++otwarcie.current;
    // Zapis wysłany przed blokadą może się jeszcze udać, a wtedy szkicu już nie ma
    await zapisy.current;
    if (nr !== otwarcie.current || !vault.draft.current) return false;
    if (pytaj && !(await vault.confirmReveal())) return false;
    const tekst = await vault.readDraft();
    zglosUtrate();
    if (tekst === null || nr !== otwarcie.current) return false;
    const szkic = JSON.parse(tekst) as { entryId: string | null; version: string | null; form: PasswordForm };
    const entry = teraz.current.entries.find((e) => e.id === szkic.entryId) ?? null;
    const stored = entry ? await odczytaj(entry) : { password: "", note: "" };
    if (nr !== otwarcie.current) return false;
    setOkno({
      kind: "password",
      entry,
      stored,
      initial: szkic.form,
      version: entry && szkic.version,
      reveal: false,
      asks: true,
      notice: szkic.entryId !== null && !entry ? "Tego wpisu nie ma już w sejfie. Zapis doda nowy." : undefined,
    });
    return true;
  }

  // entry null = nowy wpis
  async function otworz(wybranyWpis: Entry | null, generate: boolean) {
    // Nowe okno zastąpiłoby niezapisany szkic, np. po anulowanym pytaniu o hasło główne
    if (vault.draft.current) {
      const proba = otwarcie.current + 1;
      if (await przywroc(true)) return void toast("Najpierw zapisz albo odrzuć to hasło.");
      // Anulowano, zablokowano albo kliknięto coś innego; nieczytelny szkic już zniknął i nie zatrzymuje nowego okna
      if (vault.draft.current || proba !== otwarcie.current) return;
    }
    const nr = ++otwarcie.current;
    if (wybranyWpis === null) {
      const initial = { service: "", login: "", url: "", password: generatePassword(GENERATOR), note: "", categoryId: newEntryCategory(data, filtr.tab), tfa: false };
      return setOkno({ kind: "password", entry: null, stored: { password: "", note: "" }, initial, version: null, reveal: false, asks: false });
    }
    if (!(await vault.confirmReveal())) return;
    // Wpis mógł się odświeżyć, gdy okno z pytaniem było otwarte
    const entry = teraz.current.entries.find((e) => e.id === wybranyWpis.id);
    if (!entry || nr !== otwarcie.current) return;
    const stored = await odczytaj(entry);
    if (nr !== otwarcie.current) return;
    const { service, login, url, categoryId, tfa } = entry;
    const password = generate ? generatePassword(GENERATOR) : (stored.password ?? "");
    setOkno({
      kind: "password",
      entry,
      stored,
      initial: { service, login, url, password, note: stored.note ?? "", categoryId, tfa },
      version: entry.version,
      reveal: generate,
      asks: false,
    });
  }
  const dodaj = () => void otworz(null, true);

  return (
    <div className="relative flex min-w-0 flex-1 flex-col">
      <ModuleHeader
        title="Hasła"
        webAction={
          odblokowany && (
            <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={dodaj}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Dodaj hasło
            </Button>
          )
        }
      />

      {status === "nieobslugiwany" && (
        <div className="px-7 pt-6">
          <VaultBanner />
        </div>
      )}

      {vault.loadFailed && (
        <div className="px-7 pt-6">
          <div role="alert" className="flex items-center justify-between gap-3 rounded-[12px] border border-black/[.07] bg-white px-6 py-4 text-sm shadow-xs">
            Nie udało się wczytać sejfu.
            <Button size="sm" variant="outline" className="border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6]" onClick={vault.retry}>
              Spróbuj ponownie
            </Button>
          </div>
        </div>
      )}

      {/* Karta leży w tej samej komórce siatki co szkielet, więc strona rośnie razem z nią */}
      {(status === "zablokowany" || status === "brak" || (status === "ladowanie" && !vault.loadFailed)) && (
        <div className="grid px-7 pt-6 pb-10 *:[grid-area:1/1]">
          <VaultBackdrop />
          {status === "ladowanie" && (
            <span role="status" className="sr-only">
              Wczytywanie sejfu…
            </span>
          )}
          {status === "zablokowany" && (
            <div className="z-[2] mt-24 w-[420px] justify-self-center">
              <VaultUnlockCard count={entries.length} />
            </div>
          )}
          {status === "brak" && (
            <div className="z-[2] mt-9 w-[480px] justify-self-center">
              <VaultSetup />
            </div>
          )}
        </div>
      )}

      {odblokowany && (
        <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
          <div className={WEJSCIE}>
            <span className="kk">:: 01 · Hasła · sejf zero-knowledge</span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              Hasła<span className="text-[#8a8a86]"> / sejf</span>
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">Szyfrowane end-to-end. Odszyfrowujemy tylko w tej przeglądarce, po wpisaniu hasła głównego.</p>
          </div>

          <VaultBar className={cn("[animation-delay:30ms]", WEJSCIE)} />

          {/* Liczby krojem tekstowym i odstępy paska jak w makiecie tego ekranu */}
          <div
            className={cn(
              "[animation-delay:60ms] [&_[data-slot=progress]]:mt-[7px] [&_[data-slot=progress]]:mb-[3px] [&_[data-slot=progress-indicator]]:animate-[rh-fill_.8s_cubic-bezier(.16,1,.3,1)_backwards] [&_b]:font-sans! [&_b]:text-[32px]!",
              WEJSCIE,
            )}
          >
            <MoneyReadouts
              label="Raport bezpieczeństwa"
              items={readouts(data, checks, filtr.issue).map((r) => ({
                k: r.k,
                v: r.v,
                u: r.u,
                bar: r.bar ?? undefined,
                barTone: true,
                note: nieudana && r.v === "—" ? "nie sprawdzono" : r.d,
                noteEnd: r.dEnd,
                noteTone: r.tone ? ({ up: "up", dn: "down", rk: "warn" } as const)[r.tone] : undefined,
                sub: r.sub,
                tip: { rows: r.rows, note: r.note },
                pressed: r.issue !== null && r.issue === filtr.issue,
                onClick: () => setFiltr((f) => ({ ...f, tab: null, issue: r.issue === f.issue ? null : r.issue })),
              }))}
            />
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_380px] items-start gap-4 max-[1340px]:grid-cols-1">
            <section aria-labelledby="pl-t" className={cn("@container/wpisy min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs [animation-delay:90ms]", WEJSCIE)}>
              <EntriesTable
                data={data}
                checks={checks}
                failed={nieudana}
                filter={filtr}
                selectedId={wybrany}
                onFilter={(f) => setFiltr((stary) => ({ ...stary, ...f }))}
                onSelect={setWybrany}
                onCopy={(e) => void kopiujHaslo(e)}
                onRetry={() => {
                  setAnaliza(null);
                  setPodejscie((n) => n + 1);
                }}
                onAdd={dodaj}
                onCategories={() => setOkno({ kind: "categories" })}
              />
            </section>
            <EntryDetails
              data={data}
              entry={entries.find((e) => e.id === wybrany) ?? null}
              checks={checks}
              logVersion={wersjaHistorii}
              className={WEJSCIE}
              onCopyLogin={(e) => void copy(async () => e.login, "login")}
              onCopyPassword={(e) => void kopiujHaslo(e)}
              onRevealed={(e) => zapiszZdarzenie(e, "revealed")}
              onEdit={(e, generate) => void otworz(e, generate)}
              onDelete={usunWpis}
            />
          </div>
        </div>
      )}

      {odblokowany && okno?.kind === "password" && (
        <PasswordDialog
          data={data}
          entry={okno.entry}
          stored={okno.stored}
          initial={okno.initial}
          version={okno.version}
          reveal={okno.reveal}
          asks={okno.asks}
          notice={okno.notice}
          print={aktualna?.wynik?.print ?? null}
          checks={checks}
          notify={komunikat}
          onSaving={(p) => {
            zapisy.current = Promise.all([zapisy.current, p]);
          }}
          onEntry={dopiszZapisany}
          onClose={() => setOkno(null)}
          onSaved={(id) => {
            setOkno(null);
            setWybrany(id);
            setWersjaHistorii((n) => n + 1);
            router.refresh();
          }}
        />
      )}

      {odblokowany && okno?.kind === "categories" && <CategoriesDialog data={data} onClose={() => setOkno(null)} />}
    </div>
  );
}
