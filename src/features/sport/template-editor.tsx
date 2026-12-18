"use client";

// Edytor szablonu (CMWorkoutTemplates, widok edycji): odczyt z liczb, nazwa i dni (z godziną startu przy wybranych dniach),
// tabela ćwiczeń (serie −/+, cel serii, przerwa „m:ss”, edycja ćwiczenia, kolejność, usuwanie) i lista ćwiczeń z „Utwórz „…””.
// Zapis wraca na listę z toastem albo do okna planu, z którego przyszliśmy; „Usuń szablon” przechodzi na listę, która usuwa go z „Cofnij”.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDownIcon, ChevronUpIcon, MinusIcon, PencilIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { toast } from "sonner";

import { TimePicker } from "@/components/controls";
import { HeaderSidebarToggle } from "@/components/shell/header-tools";
import { Button } from "@/components/ui/button";
import { NotificationBell } from "@/features/notifications/inbox";
import { showLimit } from "@/features/plan/limits";
import { cn } from "@/lib/utils";
import { saveTemplate } from "./actions";
import { ExerciseDialog } from "./exercise-dialog";
import { ExerciseIcon, NewExerciseRow } from "./gym-dialogs";
import { catalogMeta, EXERCISE_LIBRARY, exerciseCatalog, type CatalogItem } from "./library";
import type { SportProfile, TemplateWithItems } from "./load-sport";
import { DEFAULT_REST_S, estimateMinutes, EXERCISE_KINDS, formatLastUsed, formatRest, parseRest, type ExerciseRow } from "./model";
import { BLAD_ZAPISU } from "./sport-dialog";
import { SportReadouts } from "./sport-readouts";
import { plainText } from "./sport-table-model";
import type { Readout } from "./stats-model";

export type TemplateEditorData = {
  profile: SportProfile;
  exercises: ExerciseRow[];
  template: TemplateWithItems | null; // null = nowy szablon
  used: string[]; // własne ćwiczenia z zapisanymi seriami (zablokowany sposób mierzenia)
};

type Wiersz = {
  key: string;
  name: string;
  sets: number;
  reps: string;
  rest: string; // "m:ss" wpisywane ręcznie
};

const DNI = ["pn", "wt", "śr", "cz", "pt", "sb", "nd"]; // indeks + 1 = dzień w weekdays
const DNI_PELNE = ["poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"];
const DOMYSLNA_GODZINA = "17:00";
const KARTA = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const NAGLOWEK = "flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4";
const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
// Komórki tabeli ćwiczeń mają 12 px po bokach (nagłówek 24 px), jak .sx-tt.et w makiecie
const TD = "border-t border-black/[.07] px-3 py-1.5 align-middle";
const POLE =
  "h-8 w-24 rounded-md border border-black/10 bg-white px-2.5 font-mono text-[13px] tabular-nums shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-[#d92d20] aria-invalid:shadow-[0_0_0_3px_rgba(217,45,32,.12)]";
const KROK = "inline-flex h-8 w-7 cursor-pointer items-center justify-center border-0 bg-white text-[#52525b] outline-none hover:bg-[#f4f4f5] focus-visible:shadow-focus-inset";
const IKONA = "size-7 text-[#52525b] disabled:opacity-35";

// Stan formularza z szablonu (albo pusty dla nowego)
function stanPoczatkowy(template: TemplateWithItems | null) {
  return {
    name: template?.name ?? "",
    days: template ? [...template.weekdays] : [],
    startTime: template ? template.start_time.slice(0, 5) : DOMYSLNA_GODZINA,
    rows: (template?.items ?? []).map(
      (i): Wiersz => ({ key: i.id, name: i.exerciseName, sets: i.sets_count, reps: i.reps_text, rest: formatRest(i.rest_s) }),
    ),
  };
}

export function TemplateEditor({
  data,
  plan = null,
}: {
  data: TemplateEditorData;
  // Parametry okna „Zaplanuj trening”, z którego przyszliśmy: po zapisie wracamy do niego z nowym szablonem
  plan?: string | null;
}) {
  const router = useRouter();
  const { template, profile } = data;

  const [form, setForm] = useState(() => stanPoczatkowy(template));
  const [q, setQ] = useState("");
  const [tried, setTried] = useState(false);
  const [zapisuje, setZapisuje] = useState(false);
  const [blad, setBlad] = useState<string | null>(null);
  const licznik = useRef(0);
  const [okno, setOkno] = useState<{ item: CatalogItem; restS: number } | { item: null; name: string } | null>(null);
  // Ćwiczenia zapisane w tym edytorze, zanim przyjdą świeże dane
  const [zapisane, setZapisane] = useState<CatalogItem[]>([]);
  // Zapis ćwiczenia też odświeża dane ekranu, ale wtedy formularz ma zostać
  const [zostaje, setZostaje] = useState(false);
  useLayoutEffect(
    () => () => {
      setOkno(null);
      setZostaje(false);
    },
    [],
  );
  const lista = plan ? `/sport?${plan}` : "/sport/szablony";

  // Next 16 Activity zachowuje stan trasy: nowe dane z serwera (ponowne wejście) zaczynają formularz od nowa
  const [zrodlo, setZrodlo] = useState(data);
  if (data !== zrodlo) {
    setZrodlo(data);
    setZapisane([]);
    setZostaje(false);
    if (!zostaje) {
      setForm(stanPoczatkowy(template));
      setQ("");
      setTried(false);
      setZapisuje(false);
      setBlad(null);
    }
  }

  const { name, days, startTime, rows } = form;
  const nazwa = name.trim();
  const serie = rows.reduce((a, r) => a + r.sets, 0);
  const zlaPrzerwa = rows.some((r) => parseRest(r.rest) === null);
  // Kolejność biblioteki jak w EXERCISE_LIBRARY (najpopularniejsze wielostawowe na początku), własne ćwiczenia po niej
  const katalog = useMemo(() => {
    const kolejnosc = new Map(EXERCISE_LIBRARY.map((l, i) => [l.name.toLowerCase(), i]));
    const miejsce = (n: string) => kolejnosc.get(n.toLowerCase()) ?? kolejnosc.size;
    const reszta = exerciseCatalog(data.exercises).filter((p) => !zapisane.some((z) => z.id === p.id || z.name.toLowerCase() === p.name.toLowerCase()));
    return [...reszta, ...zapisane].sort((a, b) => miejsce(a.name) - miejsce(b.name));
  }, [data.exercises, zapisane]);
  const znajdz = (n: string) => katalog.find((p) => p.name.toLowerCase() === n.trim().toLowerCase());

  // Biblioteka: bez ćwiczeń już dodanych, do 8 pozycji (jak w makiecie); szukanie bez ogonków
  const fraza = plainText(q.trim());
  const dodane = new Set(rows.map((r) => r.name.toLowerCase()));
  const biblioteka = katalog
    .filter((p) => !p.hidden && !dodane.has(p.name.toLowerCase()) && (fraza === "" || plainText(`${p.name} ${p.group}`).includes(fraza)))
    .slice(0, 8);
  // Nazwa nowego ćwiczenia; zajętej nie proponujemy
  const nowaNazwa = znajdz(q) ? "" : q.trim();

  function dodaj(p: CatalogItem) {
    licznik.current += 1;
    const wiersz = { key: `nowe-${licznik.current}`, name: p.name, sets: 3, reps: EXERCISE_KINDS[p.kind].celStart, rest: formatRest(p.restS ?? DEFAULT_REST_S) };
    setForm((f) => ({ ...f, rows: [...f.rows, wiersz] }));
    setQ("");
  }

  function poZapisieCwiczenia(z: CatalogItem, przed: CatalogItem | null) {
    setOkno(null);
    setZapisane((s) => [...s.filter((x) => x.id !== z.id), z]);
    if (!przed) {
      dodaj(z);
      toast(`Dodano „${z.name}” do szablonu i do Ćwiczeń`);
      return;
    }
    // Wiersz pamięta nazwę, a inny sposób mierzenia podmienia też cel serii (w bazie robi to zapis ćwiczenia)
    const innyCel = EXERCISE_KINDS[przed.kind].target !== EXERCISE_KINDS[z.kind].target;
    setForm((f) => ({
      ...f,
      rows: f.rows.map((r) => (r.name.toLowerCase() === przed.name.toLowerCase() ? { ...r, name: z.name, ...(innyCel && { reps: EXERCISE_KINDS[z.kind].celStart }) } : r)),
    }));
    toast(`Zapisano „${z.name}”`);
  }

  function zmienWiersz(i: number, patch: Partial<Wiersz>) {
    setForm((f) => ({ ...f, rows: f.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  }

  function przesun(i: number, kierunek: -1 | 1) {
    const j = i + kierunek;
    if (j < 0 || j >= rows.length) return;
    setForm((f) => {
      const nowe = [...f.rows];
      [nowe[i], nowe[j]] = [nowe[j], nowe[i]];
      return { ...f, rows: nowe };
    });
  }

  async function zapisz() {
    if (zapisuje) return;
    if (nazwa === "" || rows.length === 0 || zlaPrzerwa) {
      setTried(true);
      return;
    }
    setZapisuje(true);
    setBlad(null);
    try {
      const wynik = await saveTemplate({
        ...(template ? { id: template.id } : {}),
        name: nazwa,
        weekdays: [...days].sort((a, b) => a - b),
        startTime,
        items: rows.map((r) => ({ exerciseName: r.name, setsCount: r.sets, repsText: r.reps.trim(), restS: parseRest(r.rest) as number })),
      });
      if (wynik.ok) {
        toast(`${template ? "Zapisano" : "Dodano"} szablon „${nazwa}”`);
        // Nowy szablon zastępuje w adresie ten wybrany wcześniej w oknie planu
        const powrot = new URLSearchParams(plan ?? "");
        if (wynik.id) powrot.set("szablon", wynik.id);
        router.push(plan ? `/sport?${powrot}` : lista);
        return;
      }
      setBlad(wynik.message);
      showLimit(wynik);
    } catch {
      setBlad(BLAD_ZAPISU);
    }
    setZapisuje(false);
  }

  const odczyt: Readout[] = [
    { k: "Ćwiczenia", v: String(rows.length), u: "ćw.", sub: "", note: "kolejność = kolejność w treningu" },
    {
      k: "Serie",
      v: String(serie),
      u: "serii",
      sub: "",
      note: rows.length > 0 ? `śr. ${(serie / rows.length).toFixed(1).replace(".", ",")} na ćwiczenie` : "dodaj ćwiczenia",
    },
    {
      k: "Szacowany czas",
      v: rows.length > 0 ? String(estimateMinutes(rows.map((r) => ({ sets_count: r.sets, rest_s: parseRest(r.rest) ?? 0 })))) : "—",
      u: rows.length > 0 ? "min" : "",
      sub: "",
      note: "serie, przerwy i 5 min rozgrzewki",
    },
    {
      k: "Dni",
      v: String(days.length),
      u: "/ 7",
      sub: "",
      note: days.length > 0 ? [...days].sort((a, b) => a - b).map((d) => DNI[d - 1]).join(", ") : "bez dnia",
    },
  ];

  return (
    <div className="flex min-w-0 flex-col">
      <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border bg-white px-8 py-2">
        <nav aria-label="Okruszki" className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          <HeaderSidebarToggle />
          <Link href="/dzis" className="rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus">
            rhytm
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/sport" className="rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus">
            Sport
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/sport/szablony" className="rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus">
            Szablony treningów
          </Link>
          <span aria-hidden="true">/</span>
          <b className="min-w-0 truncate font-medium text-foreground">{nazwa || "Nowy szablon"}</b>
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <NotificationBell />
          <Button asChild variant="outline" className="border-black/10 bg-white hover:bg-[#f4f4f5]">
            <Link href={lista}>Anuluj</Link>
          </Button>
          <Button disabled={zapisuje} onClick={() => void zapisz()}>
            Zapisz szablon
          </Button>
        </div>
      </header>

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4 pb-4", WEJSCIE)}>
          <div className="min-w-0">
            <span className="kk">:: 01 · Sport · szablony · edycja</span>
            <h1 className="m-0 mt-1.5 -mb-1 truncate pb-1 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              {template ? `Edytuj: ${nazwa}` : "Nowy szablon"}
            </h1>
            <p className="m-0 mt-1.5 max-w-[640px] text-sm leading-5 text-[#52525b]">
              {template
                ? `${template.last_used_at ? `ostatnio ${formatLastUsed(template.last_used_at, profile.timezone).replace(" ", ". ")}` : "jeszcze nieużywany"} · zmiany obejmą kolejne treningi`
                : "Nazwij szablon, wybierz dni i dodaj ćwiczenia."}
            </p>
          </div>
          {template && (
            <Button variant="ghost" className="text-[#b42318] hover:bg-[#fdecec] hover:text-[#b42318]" disabled={zapisuje} onClick={() => router.push(`/sport/szablony?usun=${template.id}`)}>
              Usuń szablon
            </Button>
          )}
        </div>

        <div className={cn(WEJSCIE, "mb-4")} style={{ animationDelay: "30ms" }}>
          <SportReadouts goals={[]} month={odczyt} label="Podsumowanie" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4">
          <div className="flex min-w-0 flex-col gap-4">
            <section aria-labelledby="ed-szablon" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "60ms" }}>
              <div className={NAGLOWEK}>
                <h2 id="ed-szablon" className="kk m-0 font-normal">
                  :: 02 · <b>Szablon</b> · nazwa i dni
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-4 px-6 py-4">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor="ed-nazwa" className="kk">
                    Nazwa szablonu
                  </label>
                  <input
                    id="ed-nazwa"
                    type="text"
                    value={name}
                    maxLength={60}
                    placeholder="np. Push"
                    aria-invalid={tried && nazwa === "" ? true : undefined}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    className="h-9 w-full rounded-md border border-black/10 bg-white px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-[#d92d20] aria-invalid:shadow-[0_0_0_3px_rgba(217,45,32,.12)]"
                  />
                  {tried && nazwa === "" && <span className="text-xs text-[#b42318]">Wpisz nazwę szablonu.</span>}
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                  <span className="kk">Dni w tygodniu</span>
                  <div role="group" aria-label="Dni w tygodniu" className="grid grid-cols-7 overflow-hidden rounded-md border border-black/10 bg-white">
                    {DNI.map((etykieta, i) => {
                      const dzien = i + 1;
                      const wlaczony = days.includes(dzien);
                      return (
                        <button
                          key={etykieta}
                          type="button"
                          aria-pressed={wlaczony}
                          aria-label={DNI_PELNE[i]}
                          onClick={() => setForm((f) => ({ ...f, days: wlaczony ? f.days.filter((d) => d !== dzien) : [...f.days, dzien] }))}
                          className={cn(
                            "h-[34px] cursor-pointer border-0 border-l border-black/10 font-mono text-[11.5px] tracking-[.07em] uppercase outline-none first:border-l-0 focus-visible:shadow-focus-inset",
                            wlaczony ? "bg-[#3f7350] text-white" : "bg-white text-[#52525b] hover:bg-[#f4f4f5]",
                          )}
                        >
                          {etykieta}
                        </button>
                      );
                    })}
                  </div>
                  {/* Godzina startu ma sens tylko, gdy szablon sam planuje treningi */}
                  {days.length > 0 && (
                    <span className="mt-1 inline-flex items-center gap-2 text-[13px] text-[#52525b]">
                      Start o
                      <TimePicker value={startTime} onChange={(v) => setForm((f) => ({ ...f, startTime: v }))} ariaLabel="Godzina startu" clock={profile.clock} />
                    </span>
                  )}
                </div>
              </div>
            </section>

            <section aria-labelledby="ed-cwiczenia" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "90ms" }}>
              <div className={NAGLOWEK}>
                <h2 id="ed-cwiczenia" className="kk m-0 font-normal">
                  :: 03 · <b>Ćwiczenia</b> · {rows.length}
                </h2>
                <span className="kk">kolejność = kolejność w treningu</span>
              </div>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th scope="col" className={cn(TH, "w-9")}>#</th>
                    <th scope="col" className={TH}>Ćwiczenie</th>
                    <th scope="col" className={TH}>Serie</th>
                    <th scope="col" className={TH}>Cel serii</th>
                    <th scope="col" className={TH}>Przerwa</th>
                    <th scope="col" className={TH}>
                      <span className="sr-only">Kolejność i usuwanie</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const cwiczenie = znajdz(r.name);
                    const cel = EXERCISE_KINDS[cwiczenie?.kind ?? "wr"].target;
                    return (
                      <tr key={r.key} aria-label={r.name}>
                        <td className={cn(TD, "font-mono text-[12.5px] text-[#52525b] tabular-nums")}>{i + 1}</td>
                        <td className={TD}>
                          <span className="flex min-w-0 items-center gap-2.5">
                            <ExerciseIcon name={r.name} group={cwiczenie?.group ?? "Inne"} />
                            <b className="min-w-0 leading-5 font-medium wrap-anywhere">{r.name}</b>
                          </span>
                        </td>
                        <td className={TD}>
                          <span className="inline-flex items-center overflow-hidden rounded-md border border-black/10 shadow-xs">
                            <button type="button" aria-label={`Mniej serii: ${r.name}`} className={KROK} onClick={() => zmienWiersz(i, { sets: Math.max(1, r.sets - 1) })}>
                              <MinusIcon aria-hidden="true" className="size-3.5" />
                            </button>
                            <b data-testid={`serie-${r.name}`} className="min-w-[26px] text-center font-semibold tabular-nums">
                              {r.sets}
                            </b>
                            <button type="button" aria-label={`Więcej serii: ${r.name}`} className={KROK} onClick={() => zmienWiersz(i, { sets: Math.min(10, r.sets + 1) })}>
                              <PlusIcon aria-hidden="true" className="size-3.5" />
                            </button>
                          </span>
                        </td>
                        <td className={TD}>
                          <span className="inline-flex items-center gap-2">
                            <input type="text" value={r.reps} maxLength={20} aria-label={`${cel}: ${r.name}`} onChange={(e) => zmienWiersz(i, { reps: e.target.value })} className={POLE} />
                            <span className="kk">{cel}</span>
                          </span>
                        </td>
                        <td className={TD}>
                          <input
                            type="text"
                            value={r.rest}
                            aria-label={`Przerwa: ${r.name}`}
                            aria-invalid={tried && parseRest(r.rest) === null ? true : undefined}
                            onChange={(e) => zmienWiersz(i, { rest: e.target.value })}
                            className={POLE}
                          />
                        </td>
                        <td className={TD}>
                          <span className="flex justify-end gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className={IKONA}
                              aria-label={`Edytuj ćwiczenie: ${r.name}`}
                              title="Edytuj ćwiczenie"
                              disabled={!cwiczenie}
                              onClick={() => cwiczenie && setOkno({ item: cwiczenie, restS: parseRest(r.rest) ?? DEFAULT_REST_S })}
                            >
                              <PencilIcon aria-hidden="true" className="size-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon-sm" className={IKONA} aria-label={`Wyżej: ${r.name}`} disabled={i === 0} onClick={() => przesun(i, -1)}>
                              <ChevronUpIcon aria-hidden="true" className="size-4" />
                            </Button>
                            <Button variant="ghost" size="icon-sm" className={IKONA} aria-label={`Niżej: ${r.name}`} disabled={i === rows.length - 1} onClick={() => przesun(i, 1)}>
                              <ChevronDownIcon aria-hidden="true" className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className={IKONA}
                              aria-label={`Usuń: ${r.name}`}
                              onClick={() => setForm((f) => ({ ...f, rows: f.rows.filter((_, j) => j !== i) }))}
                            >
                              <XIcon aria-hidden="true" className="size-4" />
                            </Button>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length === 0 && (
                <div className="flex flex-col items-center gap-1.5 border-t border-black/[.07] py-7 text-center">
                  <b className="font-medium">Brak ćwiczeń</b>
                  <span className="text-xs text-[#52525b]">Dodaj je z listy po prawej.</span>
                  {tried && <span role="alert" className="text-xs text-[#b42318]">Dodaj przynajmniej jedno ćwiczenie.</span>}
                </div>
              )}
              {tried && zlaPrzerwa && <p className="m-0 border-t border-black/[.07] px-6 py-2 text-xs text-[#b42318]">Przerwa w formacie m:ss, np. 2:00.</p>}
              {blad && (
                <p role="alert" className="m-0 border-t border-black/[.07] px-6 py-2.5 text-[13px] text-[#b42318]">
                  {blad}
                </p>
              )}
              <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] text-muted-foreground">
                Powtórzenia możesz wpisać jako zakres (8–10), czas jako 45 s albo 1:30. Przerwa w formacie m:ss, liczy się do szacowanego czasu.
              </p>
            </section>
          </div>

          <aside className="flex min-w-0 flex-col gap-4">
            <section aria-labelledby="ed-biblioteka" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "120ms" }}>
              <div className={NAGLOWEK}>
                <h2 id="ed-biblioteka" className="kk m-0 font-normal">
                  :: 04 · <b>Dodaj ćwiczenie</b>
                </h2>
                <Link href="/sport/cwiczenia" className="rounded-sm text-xs leading-4 whitespace-nowrap text-[#2f5239] underline underline-offset-2 outline-none focus-visible:shadow-focus">
                  Cała lista
                </Link>
              </div>
              <div className="px-6 pt-4 pb-1">
                <label className="flex h-9 items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                  <SearchIcon aria-hidden="true" className="size-3.5 flex-none" />
                  <input
                    type="search"
                    aria-label="Szukaj ćwiczenia"
                    placeholder="Szukaj albo wpisz nowe…"
                    value={q}
                    maxLength={60}
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      if (q.trim() === "") return;
                      // Pierwsze z listy; ćwiczenie z szablonu drugi raz się nie dodaje, a nieznane otwiera okno
                      if (biblioteka[0]) dodaj(biblioteka[0]);
                      else if (nowaNazwa) setOkno({ item: null, name: nowaNazwa });
                      else setQ("");
                    }}
                    className="w-full min-w-0 border-0 bg-transparent text-[13px] text-[#18181b] outline-none"
                  />
                </label>
              </div>
              <div className="flex flex-col gap-0.5 px-3.5 pt-2 pb-3.5">
                {biblioteka.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => dodaj(p)}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-[8px] border-0 bg-transparent px-2 py-[7px] text-left outline-none hover:bg-[#f4f4f5] focus-visible:shadow-focus-inset"
                  >
                    <ExerciseIcon name={p.name} group={p.group} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <b className="truncate text-sm leading-5 font-medium">{p.name}</b>
                      <span className="kk truncate">{catalogMeta(p)}</span>
                    </span>
                    <PlusIcon aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
                  </button>
                ))}
                <NewExerciseRow
                  label={nowaNazwa ? `Utwórz „${nowaNazwa}”` : "Nowe ćwiczenie"}
                  hint="podasz partię, sprzęt i pomiar"
                  hintClass="kk mt-0.5"
                  onClick={() => setOkno({ item: null, name: nowaNazwa })}
                />
              </div>
            </section>
          </aside>
        </div>
      </div>
      {okno && (
        <ExerciseDialog
          {...okno}
          used={Boolean(okno.item?.id && data.used.includes(okno.item.id))}
          catalog={katalog}
          saveLabel="Dodaj do szablonu"
          flush={async () => {
            setZostaje(true);
            return true;
          }}
          onSaved={poZapisieCwiczenia}
          onClose={() => setOkno(null)}
        />
      )}
    </div>
  );
}
