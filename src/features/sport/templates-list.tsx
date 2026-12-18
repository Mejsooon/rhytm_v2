"use client";

// Lista szablonów (CMWorkoutTemplates, widok listy): odczyt czterech liczb, plan tygodnia z dniami szablonów
// i tabela z zakładkami, szukaniem po nazwie i ćwiczeniu oraz menu „Duplikuj” / „Usuń szablon” (z „Cofnij”).
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DumbbellIcon, MoreHorizontal, PlusIcon, SearchIcon } from "lucide-react";
import { toast } from "sonner";

import { HeaderSidebarToggle } from "@/components/shell/header-tools";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { useDeferredDelete } from "@/features/calendar/use-deferred-delete";
import { NotificationBell } from "@/features/notifications/inbox";
import { showLimit } from "@/features/plan/limits";
import { cn } from "@/lib/utils";
import { deleteTemplate, saveTemplate } from "./actions";
import { openGymLog } from "./gym-actions";
import { ExerciseIcon } from "./gym-dialogs";
import type { TemplatesData, TemplateWithItems } from "./load-sport";
import { estimateMinutes, formatLastUsed, plPlural } from "./model";
import { BLAD_ZAPISU } from "./sport-dialog";
import { SEG_ITEM } from "./sport-filters";
import { plainText } from "./sport-table-model";
import { weekRange } from "./sport-week";
import { SportReadouts } from "./sport-readouts";
import type { Readout } from "./stats-model";

const DNI = ["", "pn", "wt", "śr", "cz", "pt", "sb", "nd"];
const DNI_PELNE = ["", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"];
const KARTA = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const NAGLOWEK = "flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4";
const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "border-t border-black/[.07] px-3 py-2.5 align-middle first:pl-6 last:pr-6";
const LICZBY = "text-right font-mono text-[12.5px] whitespace-nowrap tabular-nums";

// Odroczone usunięcie szablonu
type Usuwany = { id: string; name: string };
const slowo = (n: number, a: string, b: string, c: string) => plPlural(n, a, b, c).replace(/^\d+ /, "");

export function TemplatesList({
  data,
  deleteId,
}: {
  data: TemplatesData;
  // ?usun={id} z edytora: tu szablon znika, z „Cofnij” w toaście
  deleteId: string | null;
}) {
  const router = useRouter();
  const { profile, today } = data;

  const odroczone = useDeferredDelete<Usuwany>({
    delayMs: 6000,
    commit: async ({ id }) => {
      try {
        return await deleteTemplate(id);
      } finally {
        // Także po błędzie: szablon mógł zniknąć
        router.refresh();
      }
    },
  });
  const ukryte = useMemo(() => new Set([...odroczone.hidden.map((j) => j.id), ...(deleteId ? [deleteId] : [])]), [odroczone.hidden, deleteId]);
  const szablony = useMemo(() => data.templates.filter((t) => !ukryte.has(t.id)), [data.templates, ukryte]);

  function usun(t: TemplateWithItems) {
    odroczone.schedule({ id: t.id, name: t.name }, `Usunięto szablon „${t.name}”`);
  }

  // ?usun=: jedno odroczone usunięcie i czysty adres. Po bieżącym kroku, bo w trybie deweloperskim React uruchamia
  // efekty dwa razy, a odmontowanie wykonuje odroczone usunięcia od razu. Szablonu może już nie być (odświeżony adres).
  const obsluzoneUsun = useRef<string | null>(null);
  useEffect(() => {
    if (deleteId === null) {
      obsluzoneUsun.current = null;
      return;
    }
    if (obsluzoneUsun.current === deleteId) return;
    const t = window.setTimeout(() => {
      obsluzoneUsun.current = deleteId;
      const szablon = data.templates.find((x) => x.id === deleteId);
      if (szablon) usun(szablon);
      router.replace("/sport/szablony", { scroll: false });
    });
    return () => window.clearTimeout(t);
    // usun woła tylko stabilne `schedule`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deleteId, data.templates, router]);

  const [szukaj, setSzukaj] = useState("");
  const [zakladka, setZakladka] = useState<"wszystkie" | "z-dniem" | "bez-dnia">("wszystkie");
  const fraza = plainText(szukaj.trim());
  const zDniem = szablony.filter((t) => t.weekdays.length > 0);
  const bezDnia = szablony.filter((t) => t.weekdays.length === 0);
  const widoczne = (zakladka === "z-dniem" ? zDniem : zakladka === "bez-dnia" ? bezDnia : szablony).filter(
    (t) => fraza === "" || plainText(t.name).includes(fraza) || t.items.some((i) => plainText(i.exerciseName).includes(fraza)),
  );

  // Tydzień w kolejności z profilu, z datami bieżącego tygodnia
  const kolejnosc = profile.weekStart === "mon" ? [1, 2, 3, 4, 5, 6, 7] : [7, 1, 2, 3, 4, 5, 6];
  const dzis = weekdayOf(today);
  const poczatekTygodnia = addDays(today, -kolejnosc.indexOf(dzis));
  const tydzien = kolejnosc.map((d, i) => ({ d, data: addDays(poczatekTygodnia, i), szablony: szablony.filter((t) => t.weekdays.includes(d)) }));
  const koniecTygodnia = addDays(poczatekTygodnia, 6);

  // Odczyt: czas liczymy tylko dla szablonów z ćwiczeniami (bez nich nie ma z czego)
  const dniZPlanem = tydzien.filter((x) => x.szablony.length > 0).length;
  const wolne = tydzien.filter((x) => x.szablony.length === 0).map((x) => DNI[x.d]);
  const cwiczen = szablony.reduce((a, t) => a + t.items.length, 0);
  const serii = szablony.reduce((a, t) => a + t.items.reduce((b, i) => b + i.sets_count, 0), 0);
  const czasy = szablony.filter((t) => t.items.length > 0).map((t) => ({ nazwa: t.name, min: estimateMinutes(t.items) }));
  const najdluzszy = czasy.reduce<(typeof czasy)[number] | null>((a, c) => (a === null || c.min > a.min ? c : a), null);
  const odczyt: Readout[] = [
    {
      k: "Szablony",
      v: String(szablony.length),
      u: slowo(szablony.length, "szablon", "szablony", "szablonów"),
      sub: "",
      note: `z dniem ${zDniem.length} · bez dnia ${bezDnia.length}`,
    },
    {
      k: "Dni z planem",
      v: String(dniZPlanem),
      u: "/ 7 dni",
      sub: wolne.length > 0 ? `wolne: ${wolne.join(", ")}` : "każdy dzień z planem",
      bar: { done: (dniZPlanem / 7) * 100, planned: 0 },
    },
    { k: "Ćwiczeń razem", v: String(cwiczen), u: "ćw.", sub: "", note: `${plPlural(serii, "seria", "serie", "serii")} we wszystkich` },
    {
      k: "Śr. czas",
      v: czasy.length > 0 ? String(Math.round(czasy.reduce((a, c) => a + c.min, 0) / czasy.length)) : "—",
      u: czasy.length > 0 ? "min" : "",
      sub: "",
      ...(najdluzszy && { note: `najdłuższy: ${najdluzszy.nazwa} · ${najdluzszy.min} min` }),
    },
  ];

  // „Zapisz trening”: wpis z szablonu na dziś. W dniu szablonu to jego dzisiejsze wystąpienie (serwer oddaje
  // istniejącą sesję tego dnia zamiast drugiej), w innym dniu zwykły wpis z szablonu.
  // Ref chroni przed podwójnym kliknięciem przed ponownym renderem.
  const wToku = useRef(false);
  const [startuje, setStartuje] = useState<string | null>(null);
  async function zapiszTrening(klucz: string, t: TemplateWithItems | null) {
    if (wToku.current) return;
    wToku.current = true;
    setStartuje(klucz);
    try {
      const naDzis = t !== null && t.weekdays.includes(dzis) && t.plan_since <= today;
      const wynik = await openGymLog({ date: today, ...(t && { templateId: t.id }), ...(naDzis && { occurrenceDate: today }) });
      if (wynik.ok && wynik.id) {
        // Zostajemy zablokowani aż do przejścia na ekran wpisu
        router.push(`/sport/trening/${wynik.id}`);
        return;
      }
      toast.error(wynik.ok ? BLAD_ZAPISU : wynik.message);
    } catch {
      toast.error(BLAD_ZAPISU);
    }
    wToku.current = false;
    setStartuje(null);
  }

  // „Duplikuj”: kopia „… (kopia)” bez dni, na koniec listy; limit planu Free obsługuje saveTemplate
  const kopiuje = useRef(false);
  async function duplikuj(t: TemplateWithItems) {
    if (kopiuje.current) return;
    kopiuje.current = true;
    const nazwa = `${t.name.slice(0, 52)} (kopia)`;
    try {
      const wynik = await saveTemplate({
        name: nazwa,
        weekdays: [],
        startTime: t.start_time.slice(0, 5),
        items: t.items.map((i) => ({ exerciseName: i.exerciseName, setsCount: i.sets_count, repsText: i.reps_text, restS: i.rest_s })),
      });
      if (wynik.ok) {
        const id = wynik.id;
        toast(`Zduplikowano „${t.name}”`, {
          duration: 6000,
          action: {
            label: "Cofnij",
            onClick: async () => {
              const w = id ? await deleteTemplate(id).catch(() => null) : null;
              if (!w?.ok) toast.error(w?.message ?? BLAD_ZAPISU);
              router.refresh();
            },
          },
        });
        router.refresh();
      } else if (!showLimit(wynik)) {
        toast.error(wynik.message);
      }
    } catch {
      toast.error(BLAD_ZAPISU);
    }
    kopiuje.current = false;
  }

  return (
    <div className="flex min-w-0 flex-col">
      <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border bg-white px-8 py-2">
        <nav aria-label="Okruszki" className="flex items-center gap-2 text-sm text-muted-foreground">
          <HeaderSidebarToggle />
          <Link href="/dzis" className="rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus">
            rhytm
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/sport" className="rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus">
            Sport
          </Link>
          <span aria-hidden="true">/</span>
          <b className="font-medium text-foreground">Szablony treningów</b>
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <NotificationBell />
          <Button asChild variant="outline" className="border-black/10 bg-white hover:bg-[#f4f4f5]">
            <Link href="/sport/cwiczenia">Ćwiczenia</Link>
          </Button>
          <Button variant="outline" className="border-black/10 bg-white hover:bg-[#f4f4f5]" disabled={startuje !== null} onClick={() => void zapiszTrening("bez", null)}>
            Trening bez szablonu
          </Button>
          <Button asChild>
            <Link href="/sport/szablony/nowy">
              <PlusIcon aria-hidden="true" />
              Nowy szablon
            </Link>
          </Button>
        </div>
      </header>

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("pb-4", WEJSCIE)}>
          <span className="kk">:: 01 · Sport · szablony treningów</span>
          <h1 className="m-0 mt-1.5 -mb-1 pb-1 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
            Szablony
            {szablony.length > 0 && (
              <span aria-hidden="true" className="text-[#8a8a86]">
                {" "}
                / {plPlural(szablony.length, "szablon", "szablony", "szablonów")}
              </span>
            )}
          </h1>
          {szablony.length > 0 && (
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
              {`${plPlural(szablony.length, "szablon", "szablony", "szablonów")} · ${plPlural(dniZPlanem, "dzień", "dni", "dni")} w tygodniu z planem`}
            </p>
          )}
        </div>

        {szablony.length === 0 ? (
          <section aria-label="Brak szablonów" className={cn(KARTA, WEJSCIE, "flex flex-col items-center gap-3 px-6 py-16 text-center")}>
            <span className="grid size-10 place-items-center rounded-lg bg-muted text-foreground">
              <DumbbellIcon aria-hidden="true" className="size-5" />
            </span>
            <h2 className="m-0 text-base font-semibold">Nie masz jeszcze szablonów</h2>
            <p className="m-0 max-w-sm text-sm text-[#52525b]">Szablon to gotowa lista ćwiczeń, serii i przerw. Z niego zapiszesz trening jednym kliknięciem.</p>
            <Button asChild className="mt-1">
              <Link href="/sport/szablony/nowy">
                <PlusIcon aria-hidden="true" />
                Nowy szablon
              </Link>
            </Button>
          </section>
        ) : (
          <>
            <div className={cn(WEJSCIE, "mb-4")} style={{ animationDelay: "30ms" }}>
              <SportReadouts goals={[]} month={odczyt} label="Odczyty szablonów" />
            </div>

            <section aria-labelledby="tpl-tydzien" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "60ms" }}>
              <div className={NAGLOWEK}>
                <h2 id="tpl-tydzien" className="kk m-0 font-normal">
                  :: 02 · <b>Plan tygodnia</b> · {weekRange(poczatekTygodnia, koniecTygodnia)}
                </h2>
                <span className="kk">dni przypisane w szablonach · dziś {DNI_PELNE[dzis]}</span>
              </div>
              <div className="px-6 py-4">
                <div className="grid grid-cols-7 overflow-hidden rounded-md border border-black/[.07]">
                  {tydzien.map((x) => (
                    <div
                      key={x.d}
                      data-dzis={x.d === dzis ? "" : undefined}
                      className={cn(
                        "flex min-h-[112px] min-w-0 flex-col gap-2 border-l border-black/[.07] bg-white p-2.5 first:border-l-0",
                        x.d === dzis && "bg-[#f6faf7] shadow-[inset_0_2px_0_#3f7350]",
                      )}
                    >
                      <span className={cn("kk", x.d === dzis && "text-[#2f5239]")}>{`${DNI[x.d]} · ${x.data.slice(8)}.${x.data.slice(5, 7)}`}</span>
                      {x.szablony.map((t) => (
                        <span key={t.id} className="block truncate rounded-[4px] border-l-[3px] border-[#3f7350] bg-[#eef1f5] px-2 py-1.5 text-[13px] leading-4 font-medium text-[#334155]">
                          {t.name}
                        </span>
                      ))}
                      {x.szablony.length === 0 && <span className="kk m-auto">wolne</span>}
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <Tabs asChild className="gap-0" value={zakladka} onValueChange={(v) => setZakladka(v as typeof zakladka)}>
              <section aria-labelledby="tpl-szablony" className={cn(KARTA, WEJSCIE)} style={{ animationDelay: "90ms" }}>
                <div className={cn(NAGLOWEK, "flex-wrap")}>
                  <div className="flex flex-wrap items-center gap-4">
                    <h2 id="tpl-szablony" className="kk m-0 font-normal">
                      :: 03 · <b>Szablony</b>
                    </h2>
                    <TabsList aria-label="Filtr szablonów" className="h-8 gap-0 overflow-hidden rounded-md border border-black/10 bg-white p-0 shadow-xs group-data-[orientation=horizontal]/tabs:h-8">
                      {(
                        [
                          ["wszystkie", "Wszystkie", szablony.length],
                          ["z-dniem", "Z dniem", zDniem.length],
                          ["bez-dnia", "Bez dnia", bezDnia.length],
                        ] as const
                      ).map(([klucz, nazwa, ile]) => (
                        <TabsTrigger
                          key={klucz}
                          value={klucz}
                          className={cn(SEG_ITEM, "flex-none rounded-none border-0 border-l border-black/10 first:border-l-0 group-data-[variant=default]/tabs-list:data-[state=active]:shadow-none data-[state=active]:bg-black/[.06] data-[state=active]:text-[#18181b]")}
                        >
                          {nazwa}
                          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{ile}</span>
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </div>
                  <label className="flex h-9 w-[260px] items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                    <SearchIcon aria-hidden="true" className="size-3.5 flex-none" />
                    <input
                      type="search"
                      aria-label="Szukaj szablonu"
                      placeholder="Szukaj szablonu lub ćwiczenia"
                      value={szukaj}
                      onChange={(e) => setSzukaj(e.target.value)}
                      className="w-full min-w-0 border-0 bg-transparent text-[13px] text-[#18181b] outline-none"
                    />
                  </label>
                </div>

                <TabsContent value={zakladka} tabIndex={-1}>
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        <th scope="col" className={TH}>Szablon · ćwiczenia</th>
                        <th scope="col" className={TH}>Dni</th>
                        <th scope="col" className={cn(TH, "text-right")}>Ćw.</th>
                        <th scope="col" className={cn(TH, "text-right")}>Serie</th>
                        <th scope="col" className={cn(TH, "text-right")}>Czas</th>
                        <th scope="col" className={TH}>Ostatnio</th>
                        <th scope="col" className={TH}>
                          <span className="sr-only">Akcje</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {widoczne.map((t) => {
                        const naglowek = `szablon-${t.id}`;
                        const dni = [...t.weekdays].sort((a, b) => kolejnosc.indexOf(a) - kolejnosc.indexOf(b));
                        return (
                          <tr key={t.id} aria-labelledby={naglowek} className="hover:bg-[#fcfcfb]">
                            <td className={cn(TD, "w-full max-w-0")}>
                              <span className="flex min-w-0 items-center gap-2.5">
                                <ExerciseIcon name={t.name} group="Szablon" />
                                <span className="min-w-0">
                                  <b id={naglowek} className="block truncate font-medium">
                                    {t.name}
                                  </b>
                                  <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">
                                    {t.items.slice(0, 4).map((i, idx) => (
                                      <span key={idx} className="whitespace-nowrap before:mx-[7px] before:text-muted-foreground before:content-['·'] first:before:content-none">
                                        {i.exerciseName} <i className="text-[11.5px] text-muted-foreground not-italic tabular-nums">{`${i.sets_count} × ${i.reps_text}`}</i>
                                      </span>
                                    ))}
                                    {t.items.length > 4 && (
                                      <span className="whitespace-nowrap before:mx-[7px] before:text-muted-foreground before:content-['·']">{`+ ${t.items.length - 4} więcej`}</span>
                                    )}
                                    {t.items.length === 0 && "Brak ćwiczeń"}
                                  </span>
                                </span>
                              </span>
                            </td>
                            <td className={TD}>
                              <span className="flex flex-nowrap gap-1">
                                {dni.map((d) => (
                                  <span key={d} className="inline-flex h-[22px] items-center rounded-[4px] bg-[#ecf5ee] px-[7px] font-mono text-[11px] tracking-[.07em] text-[#2f5239] uppercase">
                                    {DNI[d]}
                                  </span>
                                ))}
                                {dni.length === 0 && <span className="kk">bez dnia</span>}
                              </span>
                            </td>
                            <td className={cn(TD, LICZBY)}>{t.items.length}</td>
                            <td className={cn(TD, LICZBY)}>{t.items.reduce((a, i) => a + i.sets_count, 0)}</td>
                            <td className={cn(TD, LICZBY)}>{t.items.length > 0 ? `ok. ${estimateMinutes(t.items)} min` : "—"}</td>
                            <td className={cn(TD, "font-mono text-[12.5px] whitespace-nowrap text-[#52525b] tabular-nums")}>
                              {t.last_used_at ? `ostatnio ${formatLastUsed(t.last_used_at, profile.timezone).replace(" ", ". ")}` : "jeszcze nieużywany"}
                            </td>
                            <td className={TD}>
                              <span className="flex items-center justify-end gap-1.5">
                                <Button asChild variant="outline" size="sm" className="border-black/10 bg-white hover:bg-[#f4f4f5]">
                                  <Link href={`/sport/szablony/${t.id}`}>Edytuj</Link>
                                </Button>
                                <Button
                                  size="sm"
                                  disabled={startuje !== null}
                                  aria-busy={startuje === t.id ? true : undefined}
                                  onClick={() => void zapiszTrening(t.id, t)}
                                >
                                  Zapisz trening
                                </Button>
                                <DropdownMenu modal={false}>
                                  <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon-sm" aria-label={`Opcje: ${t.name}`}>
                                      <MoreHorizontal aria-hidden="true" className="size-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" sideOffset={6} className="w-[180px] rounded-[12px] border-black/10 p-1.5 shadow-lg">
                                    <DropdownMenuItem asChild className="cursor-pointer rounded-[8px] px-2 py-1.5 text-sm font-medium">
                                      <Link href={`/sport/szablony/${t.id}`}>Edytuj</Link>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem className="cursor-pointer rounded-[8px] px-2 py-1.5 text-sm font-medium" onSelect={() => void duplikuj(t)}>
                                      Duplikuj
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      className="cursor-pointer rounded-[8px] px-2 py-1.5 text-sm font-medium text-[#b42318] focus:text-[#b42318]"
                                      onSelect={() => usun(t)}
                                    >
                                      Usuń szablon
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {widoczne.length === 0 && (
                    <p className="m-0 border-t border-black/[.07] px-6 py-4 text-[13px] text-[#52525b]">
                      {fraza !== "" ? `Nic nie pasuje do „${szukaj.trim()}”.` : "W tej zakładce nie ma szablonów."}
                    </p>
                  )}
                </TabsContent>
                <Link
                  href="/sport/szablony/nowy"
                  className="flex h-12 items-center gap-2.5 rounded-b-[12px] border-t border-dashed border-black/[.14] px-6 text-sm text-[#18181b] no-underline outline-none hover:bg-[#f6faf7] focus-visible:shadow-focus-inset"
                >
                  <PlusIcon aria-hidden="true" className="size-4 text-[#3f7350]" />
                  <b className="font-medium">Nowy szablon</b>
                  <span className="kk">np. Full body, Góra / Dół</span>
                </Link>
              </section>
            </Tabs>
          </>
        )}
      </div>
    </div>
  );
}
