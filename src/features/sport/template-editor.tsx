"use client";

// Edytor szablonu (CMWorkoutTemplates, widok edycji): odczyt z liczb, nazwa i dni (z godziną startu przy wybranych dniach),
// tabela ćwiczeń (serie −/+, powtórzenia, przerwa „m:ss”, kolejność, usuwanie) i biblioteka ćwiczeń z „Dodaj własne” po Enter.
// Zapis wraca na listę z toastem; „Usuń szablon” przechodzi na listę, która usuwa go z „Cofnij”.
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDownIcon, ChevronUpIcon, MinusIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { toast } from "sonner";

import { TimePicker } from "@/components/controls";
import { HeaderSidebarToggle } from "@/components/shell/header-tools";
import { Button } from "@/components/ui/button";
import { NotificationBell } from "@/features/notifications/inbox";
import { showLimit } from "@/features/plan/limits";
import { cn } from "@/lib/utils";
import { saveTemplate } from "./actions";
import { exerciseCatalog, ExerciseIcon } from "./gym-dialogs";
import { EXERCISE_LIBRARY } from "./library";
import type { SportProfile, TemplateWithItems } from "./load-sport";
import { DOMYSLNA_PRZERWA_S, estimateMinutes, formatLastUsed, formatRest, parseRest, type ExerciseRow } from "./model";
import { BLAD_ZAPISU } from "./sport-dialog";
import { SportReadouts } from "./sport-readouts";
import { prosty } from "./sport-table-model";
import type { Readout } from "./stats-model";

export type TemplateEditorData = {
  profile: SportProfile;
  exercises: ExerciseRow[];
  template: TemplateWithItems | null; // null = nowy szablon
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
const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-[#71717a] uppercase first:pl-6 last:pr-6";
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

export function TemplateEditor({ data }: { data: TemplateEditorData }) {
  const router = useRouter();
  const { template, profile } = data;

  const [form, setForm] = useState(() => stanPoczatkowy(template));
  const [q, setQ] = useState("");
  const [tried, setTried] = useState(false);
  const [zapisuje, setZapisuje] = useState(false);
  const [blad, setBlad] = useState<string | null>(null);
  const licznik = useRef(0);

  // Next 16 Activity zachowuje stan trasy: nowe dane z serwera (ponowne wejście) zaczynają formularz od nowa
  const [zrodlo, setZrodlo] = useState(data);
  if (data !== zrodlo) {
    setZrodlo(data);
    setForm(stanPoczatkowy(template));
    setQ("");
    setTried(false);
    setZapisuje(false);
    setBlad(null);
  }

  const { name, days, startTime, rows } = form;
  const nazwa = name.trim();
  const serie = rows.reduce((a, r) => a + r.sets, 0);
  const zlaPrzerwa = rows.some((r) => parseRest(r.rest) === null);
  // Kolejność biblioteki jak w EXERCISE_LIBRARY (najpopularniejsze wielostawowe na początku), własne ćwiczenia po niej
  const katalog = useMemo(() => {
    const kolejnosc = new Map(EXERCISE_LIBRARY.map((l, i) => [l.name.toLowerCase(), i]));
    const miejsce = (n: string) => kolejnosc.get(n.toLowerCase()) ?? kolejnosc.size;
    return exerciseCatalog(data.exercises).sort((a, b) => miejsce(a.name) - miejsce(b.name));
  }, [data.exercises]);
  const grupa = (n: string) => katalog.find((p) => p.name.toLowerCase() === n.toLowerCase())?.group ?? "Inne";

  // Biblioteka: bez ćwiczeń już dodanych, do 8 pozycji (jak w makiecie); szukanie bez ogonków
  const fraza = prosty(q.trim());
  const dodane = new Set(rows.map((r) => r.name.toLowerCase()));
  const biblioteka = katalog
    .filter((p) => !dodane.has(p.name.toLowerCase()) && (fraza === "" || prosty(`${p.name} ${p.group}`).includes(fraza)))
    .slice(0, 8);
  const wlasne = q.trim() !== "" && !katalog.some((p) => p.name.toLowerCase() === q.trim().toLowerCase()) && !dodane.has(q.trim().toLowerCase());

  function dodaj(n: string) {
    licznik.current += 1;
    setForm((f) => ({ ...f, rows: [...f.rows, { key: `nowe-${licznik.current}`, name: n, sets: 3, reps: "8–10", rest: formatRest(DOMYSLNA_PRZERWA_S) }] }));
    setQ("");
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
        router.push("/sport/szablony");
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
            <Link href="/sport/szablony">Anuluj</Link>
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
                    <th scope="col" className={TH}>Powtórzenia</th>
                    <th scope="col" className={TH}>Przerwa</th>
                    <th scope="col" className={TH}>
                      <span className="sr-only">Kolejność i usuwanie</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.key} aria-label={r.name}>
                      <td className={cn(TD, "font-mono text-[12.5px] text-[#52525b] tabular-nums")}>{i + 1}</td>
                      <td className={TD}>
                        <span className="flex min-w-0 items-center gap-2.5">
                          <ExerciseIcon name={r.name} group={grupa(r.name)} />
                          <b className="min-w-0 truncate font-medium">{r.name}</b>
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
                        <input type="text" value={r.reps} maxLength={20} aria-label={`Powtórzenia: ${r.name}`} onChange={(e) => zmienWiersz(i, { reps: e.target.value })} className={POLE} />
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
                  ))}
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
              <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] text-[#8a8a86]">
                Powtórzenia możesz wpisać jako zakres (8–10). Przerwa w formacie m:ss, liczy się do szacowanego czasu.
              </p>
            </section>
          </div>

          <aside className="flex min-w-0 flex-col gap-4">
            <section aria-labelledby="ed-biblioteka" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "120ms" }}>
              <div className={NAGLOWEK}>
                <h2 id="ed-biblioteka" className="kk m-0 font-normal">
                  :: 04 · <b>Dodaj ćwiczenie</b>
                </h2>
                <span className="kk">biblioteka</span>
              </div>
              <div className="px-6 pt-4 pb-1">
                <label className="flex h-9 items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-[#71717a] shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                  <SearchIcon aria-hidden="true" className="size-3.5 flex-none" />
                  <input
                    type="search"
                    aria-label="Szukaj ćwiczenia"
                    placeholder="Szukaj lub wpisz własne…"
                    value={q}
                    maxLength={60}
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      const v = q.trim();
                      if (v === "") return;
                      // Nazwa z biblioteki albo własnego ćwiczenia; to, co już jest w szablonie, drugi raz się nie dodaje
                      const znane = katalog.find((p) => p.name.toLowerCase() === v.toLowerCase());
                      const nazwaCwiczenia = znane?.name ?? v;
                      if (dodane.has(nazwaCwiczenia.toLowerCase())) return;
                      dodaj(nazwaCwiczenia);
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
                    onClick={() => dodaj(p.name)}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-[8px] border-0 bg-transparent px-2 py-[7px] text-left outline-none hover:bg-[#f4f4f5] focus-visible:shadow-focus-inset"
                  >
                    <ExerciseIcon name={p.name} group={p.group} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <b className="truncate text-sm leading-5 font-medium">{p.name}</b>
                      <span className="kk text-[10.5px]">{p.group}</span>
                    </span>
                    <PlusIcon aria-hidden="true" className="size-4 flex-none text-[#a1a1aa]" />
                  </button>
                ))}
                {wlasne && (
                  <button
                    type="button"
                    onClick={() => dodaj(q.trim())}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-[8px] border-0 bg-transparent px-2 py-[7px] text-left outline-none hover:bg-[#f4f4f5] focus-visible:shadow-focus-inset"
                  >
                    <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-[8px] bg-[#f4f4f5] text-[#52525b]">+</span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <b className="truncate text-sm leading-5 font-medium">{`Dodaj własne: „${q.trim()}”`}</b>
                      <span className="kk text-[10.5px]">Enter</span>
                    </span>
                  </button>
                )}
                {biblioteka.length === 0 && !wlasne && <p className="m-0 px-2 py-3 text-[13px] text-[#52525b]">Wszystkie pasujące ćwiczenia są już w szablonie.</p>}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
