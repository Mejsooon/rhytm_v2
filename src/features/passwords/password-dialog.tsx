"use client";

// Okno hasła (CMPasswordAdd): nowy wpis i edycja, generator i szkic. Jawny tekst żyje tylko tutaj i w stanie okna w passwords-view.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Dice3, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";

import { todayIso } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHIP_OKNA, ETYKIETA } from "@/features/learn/genres-dialog";
import { addRow, deleteRow, updateRow } from "@/features/pages/actions";
import { WPIS_ZMIENIONY } from "@/features/pages/messages";
import { OPIS } from "@/features/projects/add-project-dialog";
import { plPlural } from "@/features/sport/model";
import { FERR, FLD, POLE, SportDialog, SwitchRow, useSave } from "@/features/sport/sport-dialog";
import { useVault } from "@/features/vault/vault-provider";
import { cn } from "@/lib/utils";
import { logAccess } from "./access-log";
import type { Fingerprint } from "./analysis";
import { CategoryField, focusUnsavedCategory, ID_NOWA_KATEGORIA } from "./category-field";
import { generatePassword } from "./generator";
import { score, SCORE_COLORS, SCORE_LABELS, type Check, type Entry, type FieldIds, type PasswordsData } from "./model";
import type { useEntryToast } from "./use-entry-toast";

export type PasswordForm = { service: string; login: string; url: string; password: string; note: string; categoryId: string; tfa: boolean };
// Odszyfrowane wartości wpisu z chwili otwarcia: "" = brak, null = nie da się odczytać
export type Stored = { password: string | null; note: string | null };
// Wpis po zapisie albo „Cofnij”, zanim przyjdzie z serwera; `stara` to wersja, którą zastąpił
export type Zapisany = { stara: string; entry: Entry };

export const GENERATOR = { length: 18, upper: true, digits: true, symbols: true };
const ZESTAWY = [
  ["upper", "Wielkie litery"],
  ["digits", "Cyfry"],
  ["symbols", "Symbole"],
] as const;
const NIECZYTELNE = "Nie da się odczytać. Wpisz nową wartość, żeby ją zastąpić.";
// Pola bez autouzupełniania, sprawdzania pisowni i tłumacza przeglądarki; data-* wyłączają 1Password, LastPass, Bitwarden i inne
const BEZ_MENEDZERA = {
  autoComplete: "off",
  spellCheck: false,
  autoCapitalize: "off",
  autoCorrect: "off",
  translate: "no",
  "data-1p-ignore": "",
  "data-lpignore": "true",
  "data-bwignore": "",
  "data-form-type": "other",
} as const;

function zWartosciami(e: Entry, f: FieldIds, v: Record<string, unknown>, version: string): Entry {
  const zmienione = (Object.keys(f) as (keyof FieldIds)[]).filter((k) => f[k] in v).map((k) => [k === "category" ? "categoryId" : k, v[f[k]]]);
  return { ...e, ...Object.fromEntries(zmienione), version };
}

// „Cofnij” powstaje poza komponentem, bo biblioteka komunikatów trzyma je długo po zamknięciu okna i po blokadzie,
// a funkcja z wnętrza zapisz() trzymałaby razem z nimi jawne hasło i notatkę. Wolno tu przekazać tylko szyfrogramy.
const cofnijDodanie = (id: string, version?: string) => () => deleteRow(id, version);
const cofnijEdycje = (entry: Entry, f: FieldIds, poprzednie: Record<string, unknown>, onEntry: (z: Zapisany) => void) => async () => {
  const w = await updateRow(entry.id, poprzednie, { expected: entry.version, strict: true });
  if (w.ok) onEntry({ stara: entry.version, entry: zWartosciami(entry, f, poprzednie, w.updatedAt) });
  return w;
};

export function PasswordDialog({
  data,
  entry,
  stored,
  initial,
  version,
  reveal,
  asks,
  notice,
  print,
  checks,
  notify,
  onSaving,
  onClose,
  onSaved,
  onEntry,
}: {
  data: PasswordsData;
  // Wpis z chwili otwarcia; null = nowy
  entry: Entry | null;
  stored: Stored;
  initial: PasswordForm;
  // Wersja, od której zaczęła się edycja; w odtworzonym szkicu starsza niż `entry`, gdy wpis zmienił się gdzie indziej
  version: string | null;
  // Hasło widoczne od razu (nowe hasło w edycji)
  reveal: boolean;
  // Zamknięcie pyta także bez zmian w oknie (odtworzony szkic)
  asks: boolean;
  notice?: string;
  // null = raport jeszcze się liczy
  print: Fingerprint | null;
  checks: Record<string, Check>;
  notify: ReturnType<typeof useEntryToast>;
  // Trwający zapis, także po zniknięciu okna
  onSaving: (zapis: Promise<unknown>) => void;
  onClose: () => void;
  onSaved: (id: string) => void;
  // Zostaje w „Cofnij” po zamknięciu okna, więc nie może trzymać jawnego tekstu
  onEntry: (z: Zapisany) => void;
}) {
  const router = useRouter();
  const { encrypt, draft, saveDraft, onStaleGeneration, userId } = useVault();
  const { pending, zapisz: wyslij } = useSave();
  const [form, setForm] = useState(initial);
  const [widac, setWidac] = useState(reveal);
  // Raz pokazane hasło mogło już trafić do serwisu
  const [pokazane, setPokazane] = useState(reveal);
  const [generator, setGenerator] = useState(GENERATOR);
  const [nowaKategoria, setNowaKategoria] = useState(false);
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const [pytanie, setPytanie] = useState(false);
  // Sejf założony od nowa w innej karcie: blokujemy go dopiero po zamknięciu okna, żeby treść nie zniknęła
  const [nieaktualny, setNieaktualny] = useState(false);
  const [odcisk, setOdcisk] = useState<{ haslo: string; print: string } | null>(null);

  // Blokada i wyjście z ekranu zamykają okno także w trakcie zapisu
  const otwarte = useRef(false);
  useLayoutEffect(() => {
    otwarte.current = true;
    return () => {
      otwarte.current = false;
    };
  }, []);

  // Szkic od otwarcia, bo wygenerowane hasło mogło już trafić do serwisu
  const entryId = entry?.id ?? null;
  useEffect(() => {
    void saveDraft(JSON.stringify({ entryId, version, form }));
  }, [saveDraft, entryId, version, form]);

  const haslo = form.password;
  useEffect(() => {
    if (!print || !haslo) return;
    let aktualne = true;
    print(haslo).then(
      (p) => aktualne && setOdcisk({ haslo, print: p }),
      () => {},
    );
    return () => {
      aktualne = false;
    };
  }, [print, haslo]);
  const takieSame =
    odcisk?.haslo === haslo ? data.entries.filter((e) => e.id !== entryId && checks[e.id]?.state === "ok" && checks[e.id].print === odcisk.print).map((e) => e.service || "Bez nazwy") : [];

  const noweHaslo = haslo !== (stored.password ?? "");
  const zle = {
    // Puste może zostać tylko to, co było puste albo nieczytelne
    service: form.service.trim() === "" && !(entry && entry.service.trim() === ""),
    login: form.login.trim() === "" && !(entry && entry.login.trim() === ""),
    password: haslo === "" && !(entry && !stored.password),
  };
  const sila = score(haslo);

  // Zmiana w trakcie zapisu zginęłaby razem z oknem
  const zmien = (o: Partial<PasswordForm>) => {
    if (!pending) setForm((f) => ({ ...f, ...o }));
  };
  const pokaz = (v: boolean) => {
    setWidac(v);
    if (v) setPokazane(true);
  };
  function generuj(o: typeof GENERATOR) {
    if (pending) return;
    setGenerator(o);
    zmien({ password: generatePassword(o) });
    pokaz(true);
  }
  function przelaczKategorie(v: boolean) {
    setNowaKategoria(v);
    if (!v) document.getElementById(ID_NOWA_KATEGORIA)?.focus();
  }

  function zamknij() {
    void saveDraft(null);
    onClose();
    if (nieaktualny) onStaleGeneration();
  }
  // Nowy wpis, którego nikt nie ruszył, znika bez pytania
  const doStracenia =
    haslo !== "" && (entry ? noweHaslo : asks || pokazane || haslo !== initial.password || `${form.service}${form.login}${form.url}${form.note}`.trim() !== "");

  async function zapisz() {
    if (pending) return;
    setProba(true);
    const pierwsze = zle.service ? "ph-serwis" : zle.login ? "ph-login" : zle.password ? "ph-haslo" : null;
    if (pierwsze) return document.getElementById(pierwsze)?.focus();
    if (focusUnsavedCategory()) return;

    const { fields: f } = data;
    // Nowe wartości i te, które przywróci „Cofnij”
    const values: Record<string, unknown> = {};
    const poprzednie: Record<string, unknown> = {};
    for (const k of ["service", "login", "url"] as const) {
      const tekst = form[k].trim();
      if (entry && (form[k] === entry[k] || tekst === entry[k])) continue;
      values[f[k]] = tekst;
      poprzednie[f[k]] = entry?.[k];
    }
    if (form.categoryId !== entry?.categoryId) {
      values[f.category] = form.categoryId;
      poprzednie[f.category] = entry?.categoryId;
    }
    if (form.tfa !== entry?.tfa) {
      values[f.tfa] = form.tfa;
      poprzednie[f.tfa] = entry?.tfa;
    }
    const nowaNotatka = !entry || form.note !== (stored.note ?? "");
    if (entry && Object.keys(values).length === 0 && !noweHaslo && !nowaNotatka) return zamknij();

    setBlad("");
    const zapis = wyslij(async () => {
      const [password, note] = await Promise.all([noweHaslo ? encrypt(haslo) : null, nowaNotatka && form.note !== "" ? encrypt(form.note) : null]);
      // Blokada albo wyjście w trakcie: okno wróci ze szkicu
      if (!otwarte.current) return { ok: false as const, message: "" };
      if (noweHaslo) {
        values[f.password] = password;
        values[f.changed] = todayIso(data.timezone);
        // Wartości, która nie jest szyfrogramem, serwer nie przyjmie z powrotem
        if (entry && entry.password !== "broken") {
          poprzednie[f.password] = entry.password;
          poprzednie[f.changed] = entry.changed;
        }
      }
      if (nowaNotatka) {
        values[f.note] = note;
        if (entry && entry.note !== "broken") poprzednie[f.note] = entry.note;
      }
      if (entry) {
        const w = await updateRow(entry.id, values, { expected: version ?? entry.version, strict: true });
        return w.ok ? { ok: true as const, id: entry.id, version: w.updatedAt } : w;
      }
      const w = await addRow(data.blockId, values, { strict: true });
      return w.ok ? { ok: true as const, id: w.row.id, version: w.row.updatedAt ?? undefined } : w;
    });
    onSaving(zapis);
    const w = await zapis;
    if (!w) return;

    if (!w.ok) {
      const kod = "code" in w ? w.code : undefined;
      const gdzieIndziej = kod !== undefined || w.message === WPIS_ZMIENIONY;
      // Kolumny są stałe, więc bez konfliktu wersji serwer mógł odrzucić tylko kategorię
      const bezKategorii = kod === undefined && w.message === WPIS_ZMIENIONY && f.category in values;
      // Nowe dane, np. lista kategorii; okno zostaje przy swojej wersji
      if (gdzieIndziej && kod !== "stale_generation") router.refresh();
      if (!otwarte.current) {
        // Okna już nie ma, więc nie ma z czego kopiować, a odświeżenie strony skasowałoby szkic
        const powod = bezKategorii
          ? "Nie zapisano wpisu, bo wybrana kategoria już nie istnieje."
          : gdzieIndziej
            ? `Nie zapisano wpisu, bo ${kod === "stale_generation" ? "sejf " : ""}zmienił się w innej karcie.`
            : w.message;
        // Szkicu ze starego sejfu nowy klucz nie odczyta, więc powrotu okna nie obiecujemy
        if (powod) toast.error(draft.current && kod !== "stale_generation" ? `${powod} Okno wróci po odblokowaniu sejfu na ekranie Hasła.` : powod);
        return;
      }
      if (kod === "stale_generation") setNieaktualny(true);
      if (bezKategorii) return setBlad("Wybrana kategoria już nie istnieje. Wybierz inną.");
      // Dane już się odświeżyły; przeładowanie strony skasowałoby szkic, więc go nie radzimy
      const doSkopiowania = [noweHaslo && haslo !== "" && "nowe hasło", nowaNotatka && form.note !== "" && "notatkę"].filter(Boolean).join(" i ");
      if (kod === "stale_generation") return setBlad(doSkopiowania ? `${w.message} Najpierw skopiuj ${doSkopiowania} z tego okna.` : w.message);
      setBlad(gdzieIndziej ? `Ten wpis zmienił się albo zniknął w innej karcie. ${doSkopiowania ? `Skopiuj ${doSkopiowania}, zamknij` : "Zamknij"} okno i otwórz wpis jeszcze raz.` : w.message);
      return;
    }

    void saveDraft(null);
    const nazwa = form.service.trim() || "Bez nazwy";
    if (entry) {
      if (noweHaslo && userId) logAccess(userId, entry.id, "changed");
      const stara = version ?? entry.version;
      const poZapisie = zWartosciami(entry, f, values, w.version ?? stara);
      onEntry({ stara, entry: poZapisie });
      notify(`Zapisano „${nazwa}”`, "Zapisano wpis", Object.keys(poprzednie).length === 0 ? undefined : cofnijEdycje(poZapisie, f, poprzednie, onEntry));
    } else {
      notify(`Dodano „${nazwa}” do sejfu`, "Dodano wpis do sejfu", cofnijDodanie(w.id, w.version));
    }
    onSaved(w.id);
  }

  // Gdzie przeglądarka maskuje zwykłe pole, menedżery haseł go nie przechwytują; gdzie nie, zostaje type="password"
  const maskaCss = typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("-webkit-text-security", "disc");

  const poleTekstowe = (k: "service" | "url" | "login", id: string, etykieta: string, placeholder: string, komunikat?: string) => {
    const zlePole = proba && k !== "url" && zle[k];
    return (
      <div className={FLD}>
        <label htmlFor={id} className={ETYKIETA}>
          {etykieta}
        </label>
        <Input
          {...BEZ_MENEDZERA}
          id={id}
          placeholder={placeholder}
          value={form[k]}
          aria-invalid={zlePole}
          aria-describedby={zlePole ? `${id}-blad` : undefined}
          onChange={(e) => zmien({ [k]: e.target.value })}
          className={cn(POLE, "font-sans")}
        />
        {zlePole && (
          <span id={`${id}-blad`} role="alert" className={FERR}>
            {komunikat}
          </span>
        )}
      </div>
    );
  };

  return (
    <>
      <SportDialog
        kk={`:: sejf · ${entry ? "edycja" : "nowy wpis"}`}
        title={entry ? "Edytuj hasło" : "Dodaj hasło"}
        description="Hasło i notatka zostaną zaszyfrowane przed zapisem."
        pending={pending}
        onClose={() => (doStracenia ? setPytanie(true) : zamknij())}
        onEscapeKeyDown={(e) => {
          if (!nowaKategoria) return;
          e.preventDefault();
          przelaczKategorie(false);
        }}
        info={
          (blad || notice) && (
            <p role="alert" className={cn(FERR, "mr-auto max-w-[280px]", !blad && "text-[#52525b]")}>
              {blad || notice}
            </p>
          )
        }
        actions={
          <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
            {entry ? "Zapisz" : "Dodaj do sejfu"}
          </Button>
        }
      >
        {/* Enter w każdym polu jednoliniowym zapisuje */}
        <div
          role="presentation"
          className="flex flex-none flex-col gap-3.5"
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) void zapisz();
          }}
        >
          <div className="grid grid-cols-2 items-start gap-4">
            {poleTekstowe("service", "ph-serwis", "Serwis", "np. GitHub", "Podaj nazwę serwisu.")}
            {poleTekstowe("url", "ph-adres", "Adres", "np. github.com")}
          </div>
          {poleTekstowe("login", "ph-login", "Login", "e-mail albo nazwa użytkownika", "Podaj login.")}

          <div className={FLD}>
            <label htmlFor="ph-haslo" className={ETYKIETA}>
              Hasło
            </label>
            <div className="flex items-center gap-1.5">
              <Input
                {...BEZ_MENEDZERA}
                id="ph-haslo"
                type={maskaCss || widac ? "text" : "password"}
                autoComplete={maskaCss ? "off" : "new-password"}
                value={haslo}
                aria-invalid={proba && zle.password}
                aria-describedby="ph-haslo-opis"
                onChange={(e) => zmien({ password: e.target.value })}
                // Zamaskowanego tekstu nie da się skopiować ani wyciąć (jak w zwykłym polu hasła)
                onCopy={(e) => !widac && e.preventDefault()}
                onCut={(e) => !widac && e.preventDefault()}
                className={cn(POLE, "notranslate flex-1", !widac && "[-webkit-text-security:disc]")}
              />
              <Button
                variant="outline"
                size="icon"
                aria-label={widac ? "Ukryj hasło" : "Pokaż hasło"}
                className="size-9 flex-none rounded-[6px] border-black/10 bg-white hover:bg-[#f6f6f6]"
                onClick={() => pokaz(!widac)}
              >
                {widac ? <EyeOff aria-hidden="true" className="size-[15px]" /> : <Eye aria-hidden="true" className="size-[15px]" />}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-9 flex-none rounded-[6px] border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6] has-[>svg]:px-3"
                onClick={() => generuj(generator)}
              >
                <Dice3 aria-hidden="true" className="size-3.5" />
                Generuj
              </Button>
            </div>
            <div id="ph-haslo-opis" className="flex flex-col gap-1.5">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5">
                <Progress
                  aria-hidden="true"
                  value={sila * 25}
                  style={{ "--sila": SCORE_COLORS[sila] } as CSSProperties}
                  className="bg-black/[.06] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-(--sila)"
                />
                <span className={cn("font-mono text-[11.5px] leading-4 text-muted-foreground", sila >= 3 ? "text-[#2f5239]" : sila === 2 ? "text-[#c2410c]" : sila === 1 && "text-[#b42318]")}>
                  {haslo ? `siła: ${SCORE_LABELS[sila]} · ${plPlural([...haslo].length, "znak", "znaki", "znaków")}` : "siła hasła"}
                </span>
              </div>
              {stored.password === null && haslo === "" && <span className="text-xs leading-4 text-[#52525b]">{NIECZYTELNE}</span>}
              {proba && zle.password && (
                <span role="alert" className={FERR}>
                  Wpisz hasło albo je wygeneruj.
                </span>
              )}
            </div>
            {takieSame.length > 0 && (
              <span role="alert" className="flex items-start gap-1.5 text-xs leading-4 text-[#c2410c]">
                <i aria-hidden="true" className="mt-1 size-2 flex-none rounded-[2px] bg-[#c2410c]" />
                To samo hasło masz już w: {takieSame.join(", ")}.
              </span>
            )}
          </div>

          <div className="flex flex-col gap-2.5 rounded-[8px] border border-black/[.07] bg-[#fafaf8] px-3.5 py-3">
            <div className="flex items-center gap-3">
              <label htmlFor="ph-dlugosc" className={ETYKIETA}>
                Długość
              </label>
              <input
                id="ph-dlugosc"
                type="range"
                min={8}
                max={32}
                aria-label="Długość hasła"
                value={generator.length}
                onChange={(e) => generuj({ ...generator, length: Number(e.target.value) })}
                className="min-w-0 flex-1 accent-[#3f7350]"
              />
              <b className="w-6 text-right font-medium tabular-nums">{generator.length}</b>
            </div>
            <ToggleGroup
              type="multiple"
              aria-label="Znaki w haśle"
              spacing={1.5}
              value={ZESTAWY.filter(([k]) => generator[k]).map(([k]) => k)}
              onValueChange={(v) => generuj({ ...generator, upper: v.includes("upper"), digits: v.includes("digits"), symbols: v.includes("symbols") })}
              className="flex-wrap"
            >
              {ZESTAWY.map(([k, nazwa]) => (
                <ToggleGroupItem key={k} value={k} className={CHIP_OKNA}>
                  {nazwa}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div className="grid grid-cols-2 items-start gap-4">
            <CategoryField categories={data.categories} value={form.categoryId} onChange={(categoryId) => zmien({ categoryId })} adding={nowaKategoria} onAdding={przelaczKategorie} />
            <div className={FLD}>
              <span className={ETYKIETA}>2FA</span>
              <SwitchRow label="Ma logowanie 2-etapowe" checked={form.tfa} onChange={(tfa) => zmien({ tfa })} />
            </div>
          </div>

          <div className={FLD}>
            <label htmlFor="ph-notatka" className={ETYKIETA}>
              Notatka · szyfrowana, opcjonalnie
            </label>
            {/* Poza edycją notatka jest zamaskowana, jak w szczegółach */}
            <Textarea
              {...BEZ_MENEDZERA}
              id="ph-notatka"
              rows={2}
              placeholder="np. kody zapasowe są w szufladzie"
              value={form.note}
              aria-describedby={stored.note === null && form.note === "" ? "ph-notatka-opis" : undefined}
              onChange={(e) => zmien({ note: e.target.value })}
              className={cn(OPIS, "notranslate min-h-[54px] resize-none not-focus:[-webkit-text-security:disc]")}
            />
            {stored.note === null && form.note === "" && (
              <span id="ph-notatka-opis" className="text-xs leading-4 text-[#52525b]">
                {NIECZYTELNE}
              </span>
            )}
          </div>
        </div>
      </SportDialog>

      {pytanie && (
        <SportDialog
          alert
          title="Odrzucić nowe hasło?"
          description="Nie jest zapisane w sejfie. Jeśli ustawiono je już w serwisie, skopiuj je przed odrzuceniem."
          cancelLabel="Wróć"
          pending={false}
          onClose={() => setPytanie(false)}
          actions={
            <Button className="bg-[#b42318] px-4 text-white hover:bg-[#9b1c13]" onClick={zamknij}>
              Odrzuć
            </Button>
          }
        />
      )}
    </>
  );
}
