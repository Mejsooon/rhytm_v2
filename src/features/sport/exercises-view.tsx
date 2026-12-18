"use client";

// Strona „Ćwiczenia” (CMExercises): gotowe i własne w jednej tabeli, z partią, sprzętem, ostatnim treningiem i rekordem.
// Edycja w oknie ćwiczenia; własne nieużyte można usunąć, resztę tylko ukryć z wyboru.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontal, PlusIcon, SearchIcon } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useDeferredDelete } from "@/features/calendar/use-deferred-delete";
import { CHIP } from "@/features/today/move-dialog";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { deleteExercise, saveExercise, setExerciseHidden, type ExerciseTargets } from "./exercise-actions";
import { ExerciseDialog, exerciseInput } from "./exercise-dialog";
import { bestSet, exerciseSessions } from "./exercise-stats";
import { ExerciseIcon } from "./gym-dialogs";
import { exerciseCatalog, MUSCLE_GROUPS, type CatalogItem } from "./library";
import type { ExercisesData } from "./load-sport";
import { plPlural } from "./model";
import { BLAD_ZAPISU, BTN, useUndoToast } from "./sport-dialog";
import { SEG_ITEM } from "./sport-filters";
import { SportReadouts } from "./sport-readouts";
import { plainText } from "./sport-table-model";
import { locative, type Readout } from "./stats-model";

const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "border-t border-black/[.07] px-3 py-2.5 align-middle whitespace-nowrap first:pl-6 last:pr-6";
const LICZBY = "font-mono text-[12.5px] tabular-nums";
const POZYCJA = "cursor-pointer rounded-[8px] px-2 py-1.5 text-sm font-medium";

type Zakladka = "wszystkie" | "moje" | "ukryte";

export function ExercisesView({ data }: { data: ExercisesData }) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const { today, profile, templates, setsHistory, draftSets } = data;

  const [zakladka, setZakladka] = useState<Zakladka>("wszystkie");
  const [partia, setPartia] = useState("Wszystkie");
  const [q, setQ] = useState("");
  const [okno, setOkno] = useState<{ item: CatalogItem; used: boolean } | { item: null } | null>(null);
  // Opuszczony ekran zostaje w <Activity> ze stanem, więc okno zamykamy sami
  useLayoutEffect(() => () => setOkno(null), []);

  const odroczone = useDeferredDelete<{ id: string }>({
    delayMs: 6000,
    commit: async ({ id }) => {
      try {
        return await deleteExercise(id);
      } finally {
        router.refresh();
      }
    },
  });

  // Wiersze: ostatni zakończony trening, najlepsza seria i szablony z tym ćwiczeniem
  const wiersze = useMemo(() => {
    const dzien = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}${d.slice(0, 4) === today.slice(0, 4) ? "" : `.${d.slice(0, 4)}`}`;
    return exerciseCatalog(data.exercises).map((c) => {
      const jego = c.id === null ? [] : setsHistory.filter((h) => h.sets.some((s) => s.exercise_id === c.id));
      const sesje = c.id === null ? [] : exerciseSessions(jego, c.id, c.kind, profile.weightKg);
      const ostatnia = sesje.at(-1)?.day ?? null;
      return {
        c,
        ostatnia,
        ostatnio: ostatnia ? dzien(ostatnia) : "—",
        rekord: bestSet(sesje, c.kind) ?? "—",
        szablony: templates.filter((t) => c.id !== null && t.items.some((i) => i.exercise_id === c.id)).map((t) => t.name),
        zablokowane: [...jego.flatMap((h) => h.sets), ...draftSets].some((s) => s.exercise_id === c.id && s.done),
        uzyte: jego.length > 0 || draftSets.some((s) => s.exercise_id === c.id),
      };
    });
  }, [data.exercises, setsHistory, draftSets, templates, profile.weightKg, today]);

  const usuwane = new Set(odroczone.hidden.map((j) => j.id));
  const wszystkie = wiersze.filter((w) => w.c.id === null || !usuwane.has(w.c.id));
  const widoczne = wszystkie.filter((w) => !w.c.hidden);
  const ukryte = wszystkie.filter((w) => w.c.hidden);
  const moje = widoczne.filter((w) => w.c.own);
  // Po przywróceniu ostatniego ukrytego zakładka znika
  const wybrana = zakladka === "ukryte" && ukryte.length === 0 ? "wszystkie" : zakladka;
  const fraza = plainText(q.trim());
  const lista = (wybrana === "ukryte" ? ukryte : wybrana === "moje" ? moje : widoczne).filter(
    (w) => (partia === "Wszystkie" || w.c.group === partia) && plainText(w.c.name).includes(fraza),
  );
  const wolna = q.trim() !== "" && !wszystkie.some((w) => w.c.name.toLowerCase() === q.trim().toLowerCase());
  const miesiac = today.slice(0, 7);
  const treningi = setsHistory.filter((h) => h.completed && h.startLocal.slice(0, 7) === miesiac).length;

  const odczyt: Readout[] = [
    { k: "Do wyboru", v: String(widoczne.length), u: "ćw.", sub: "", note: ukryte.length > 0 ? `ukryte: ${ukryte.length}` : "nic nie jest ukryte" },
    { k: "Moje", v: String(moje.length), u: "ćw.", sub: "", note: "dodane przez Ciebie" },
    { k: "W szablonach", v: String(wszystkie.filter((w) => w.szablony.length > 0).length), u: "ćw.", sub: "", note: plPlural(templates.length, "szablon", "szablony", "szablonów") },
    {
      k: `Trenowane ${miesiac.endsWith("-09") ? "we" : "w"} ${locative(today)}`,
      v: String(wszystkie.filter((w) => w.ostatnia?.slice(0, 7) === miesiac).length),
      u: "ćw.",
      sub: "",
      note: `${plPlural(treningi, "trening", "treningi", "treningów")} na siłowni`,
    },
  ];

  // Ukrycie i przywrócenie: jeden zapis naraz, „Cofnij” robi odwrotną zmianę
  const wToku = useRef(false);
  const [czeka, setCzeka] = useState(false);
  async function ukryj(c: CatalogItem, hidden: boolean) {
    if (wToku.current) return;
    wToku.current = true;
    setCzeka(true);
    const w = await setExerciseHidden(c.id ? { id: c.id } : { name: c.name }, hidden).catch(() => null);
    wToku.current = false;
    setCzeka(false);
    if (!w?.ok) {
      toast.error(w?.message ?? BLAD_ZAPISU);
      return;
    }
    const { id } = w;
    undoToast(`${hidden ? "Ukryto" : "Przywrócono"} „${c.name}”`, () => setExerciseHidden({ id }, !hidden));
    router.refresh();
  }

  function poZapisie(z: CatalogItem, przed: CatalogItem | null, targets?: ExerciseTargets) {
    setOkno(null);
    const id = z.id as string;
    const cofnij: () => Promise<ActionResult> = przed ? () => saveExercise({ ...exerciseInput(przed), id, ...(targets && { targets }) }) : () => deleteExercise(id);
    undoToast(przed ? `Zapisano „${z.name}”` : `Dodano „${z.name}” do Ćwiczeń`, cofnij);
    if (!przed) {
      setQ("");
      setZakladka("moje");
      setPartia("Wszystkie");
    }
    router.refresh();
  }

  const noweCwiczenie = () => setOkno({ item: null });

  return (
    <div data-testid="cwiczenia" className="flex min-w-0 flex-col">
      <ModuleHeader
        title="Ćwiczenia"
        webParent="Sport"
        webParentHref="/sport"
        webAction={
          <>
            <Button asChild variant="outline" className={BTN}>
              <Link href="/sport/szablony">Szablony</Link>
            </Button>
            <Button className="gap-1.5 px-4 has-[>svg]:px-4" onClick={noweCwiczenie}>
              <PlusIcon aria-hidden="true" className="size-[15px]" />
              Nowe ćwiczenie
            </Button>
          </>
        }
      />

      <div className="box-border flex w-full flex-col gap-9 px-7 pt-6 pb-10">
        <div className={WEJSCIE}>
          <span className="kk">:: 01 · Sport · ćwiczenia</span>
          <h2 className="m-0 mt-1.5 -mb-1 pb-1 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
            Ćwiczenia<span className="text-[#8a8a86]"> / {widoczne.length}</span>
          </h2>
          <p className="m-0 mt-1.5 max-w-[640px] text-sm leading-5 text-[#52525b]">Gotowe i własne w jednym miejscu. Z tej listy wybierasz ćwiczenia do szablonu i treningu.</p>
        </div>

        <div className={WEJSCIE} style={{ animationDelay: "30ms" }}>
          <SportReadouts goals={[]} month={odczyt} label="Odczyty ćwiczeń" />
        </div>

        <Tabs asChild className="gap-0" value={wybrana} onValueChange={(v) => setZakladka(v as Zakladka)}>
          <section aria-labelledby="cw-lista" className={cn("rounded-[12px] border border-black/[.07] bg-white shadow-xs", WEJSCIE)} style={{ animationDelay: "60ms" }}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
              <div className="flex flex-wrap items-center gap-4">
                <h2 id="cw-lista" className="kk m-0 font-normal">
                  :: 02 · <b>Lista</b>
                </h2>
                <TabsList aria-label="Które ćwiczenia" className="h-8 gap-0 overflow-hidden rounded-md border border-black/10 bg-white p-0 shadow-xs group-data-[orientation=horizontal]/tabs:h-8">
                  {(
                    [
                      ["wszystkie", "Wszystkie", widoczne.length],
                      ["moje", "Moje", moje.length],
                      ...(ukryte.length > 0 ? ([["ukryte", "Ukryte", ukryte.length]] as const) : []),
                    ] as const
                  ).map(([klucz, nazwa, ile]) => (
                    <TabsTrigger
                      key={klucz}
                      value={klucz}
                      className={cn(
                        SEG_ITEM,
                        "flex-none rounded-none border-0 border-l border-black/10 first:border-l-0 group-data-[variant=default]/tabs-list:data-[state=active]:shadow-none data-[state=active]:bg-black/[.06] data-[state=active]:text-[#18181b]",
                      )}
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
                  aria-label="Szukaj ćwiczenia"
                  placeholder="Szukaj ćwiczenia"
                  maxLength={60}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  className="w-full min-w-0 border-0 bg-transparent text-[13px] text-[#18181b] outline-none"
                />
              </label>
            </div>

            <ToggleGroup
              type="single"
              aria-label="Partia mięśni"
              value={partia}
              onValueChange={(v) => v && setPartia(v)}
              spacing={1.5}
              className="w-full flex-wrap border-b border-black/[.07] px-6 py-3"
            >
              {["Wszystkie", ...MUSCLE_GROUPS].map((p) => (
                <ToggleGroupItem key={p} value={p} className={CHIP}>
                  {p}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>

            <TabsContent value={wybrana} tabIndex={-1}>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    {["Ćwiczenie", "Partia", "Sprzęt", "Ostatnio", "Rekord", "Szablony"].map((n) => (
                      <th key={n} scope="col" className={TH}>
                        {n}
                      </th>
                    ))}
                    <th scope="col" className={TH}>
                      <span className="sr-only">Akcje</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map(({ c, ostatnio, rekord, szablony, zablokowane, uzyte }) => (
                    <tr key={c.id ?? c.name} aria-label={c.name} className="hover:bg-[#fcfcfb]">
                      <td className={TD}>
                        <span className="flex items-center gap-2.5">
                          <ExerciseIcon name={c.name} group={c.group} />
                          {/* Gotowe ćwiczenie, którego nikt jeszcze nie użył, nie ma własnej strony */}
                          {c.id ? (
                            <Link
                              href={`/sport/cwiczenia/${c.id}`}
                              title="Historia i rekordy"
                              className="rounded-sm font-medium text-[#18181b] no-underline underline-offset-[3px] outline-none hover:underline focus-visible:shadow-focus"
                            >
                              {c.name}
                            </Link>
                          ) : (
                            <span className="font-medium">{c.name}</span>
                          )}
                          {c.own && <span className="inline-flex h-6 items-center rounded-[4px] bg-[#f4f4f5] px-[9px] text-xs font-medium text-[#52525b]">moje</span>}
                        </span>
                      </td>
                      <td className={TD}>{c.group}</td>
                      <td className={cn(TD, "text-[#52525b]")}>{c.equipment || "—"}</td>
                      <td className={cn(TD, LICZBY)}>{ostatnio}</td>
                      <td className={cn(TD, LICZBY)}>{rekord}</td>
                      {/* Długa lista szablonów skraca się, zamiast rozpychać tabelę */}
                      <td className={cn(TD, "max-w-[320px] truncate text-[#52525b]")} title={szablony.join(", ") || undefined}>
                        {szablony.join(", ") || "—"}
                      </td>
                      <td className={TD}>
                        <span className="flex items-center justify-end gap-1.5">
                          {c.hidden ? (
                            <Button variant="outline" size="sm" className="border-black/10 bg-white text-[13.5px]" aria-label={`Przywróć: ${c.name}`} disabled={czeka} onClick={() => void ukryj(c, false)}>
                              Przywróć
                            </Button>
                          ) : (
                            <>
                              <Button variant="outline" size="sm" className="border-black/10 bg-white text-[13.5px]" aria-label={`Edytuj: ${c.name}`} onClick={() => setOkno({ item: c, used: zablokowane })}>
                                Edytuj
                              </Button>
                              <DropdownMenu modal={false}>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="icon-sm" aria-label={`Opcje: ${c.name}`} disabled={czeka}>
                                    <MoreHorizontal aria-hidden="true" className="size-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" sideOffset={6} className="w-[260px] rounded-[12px] border-black/10 p-1.5 shadow-lg">
                                  {c.id && (
                                    <>
                                      <DropdownMenuItem asChild className={POZYCJA}>
                                        <Link href={`/sport/cwiczenia/${c.id}`}>Historia i rekordy</Link>
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                    </>
                                  )}
                                  {c.own && c.id && !uzyte && szablony.length === 0 ? (
                                    <DropdownMenuItem className={cn(POZYCJA, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => odroczone.schedule({ id: c.id as string }, `Usunięto „${c.name}”`)}>
                                      Usuń
                                    </DropdownMenuItem>
                                  ) : (
                                    <DropdownMenuItem className={POZYCJA} onSelect={() => void ukryj(c, true)}>
                                      <span className="flex flex-col">
                                        <b className="font-medium">Ukryj z wyboru</b>
                                        <small className="text-xs leading-4 font-normal text-[#52525b]">historia, rekordy i szablony zostają</small>
                                      </span>
                                    </DropdownMenuItem>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {lista.length === 0 && (
                <p className="m-0 border-t border-black/[.07] px-6 py-4 text-[13px] leading-[18px] text-[#52525b]">{q.trim() ? `Nic nie pasuje do „${q.trim()}”.` : "Brak ćwiczeń w tej grupie."}</p>
              )}
            </TabsContent>
            <button
              type="button"
              onClick={noweCwiczenie}
              className="flex h-12 w-full cursor-pointer items-center gap-2.5 rounded-b-[12px] border-0 border-t border-dashed border-black/[.14] bg-transparent px-6 text-left text-sm text-[#18181b] outline-none hover:bg-[#f6faf7] focus-visible:shadow-focus-inset"
            >
              <PlusIcon aria-hidden="true" className="size-4 text-[#3f7350]" />
              <b className="font-medium">{wolna ? `Utwórz „${q.trim()}”` : "Nowe ćwiczenie"}</b>
              <span className="kk">partia, sprzęt i sposób mierzenia</span>
            </button>
          </section>
        </Tabs>
      </div>

      {okno && (
        <ExerciseDialog
          {...okno}
          name={wolna ? q.trim() : ""}
          group={partia === "Wszystkie" ? "" : partia}
          catalog={wszystkie.map((w) => w.c)}
          flush={odroczone.flush}
          onSaved={poZapisie}
          onClose={() => setOkno(null)}
        />
      )}
    </div>
  );
}
