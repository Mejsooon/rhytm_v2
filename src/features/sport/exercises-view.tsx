"use client";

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
import { SAVE_ERROR, BTN, useUndoToast } from "./sport-dialog";
import { SEG_ITEM } from "./sport-filters";
import { SportReadouts } from "./sport-readouts";
import { plainText } from "./sport-table-model";
import { locative, type Readout } from "./stats-model";

const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "border-t border-black/[.07] px-3 py-2.5 align-middle whitespace-nowrap first:pl-6 last:pr-6";
const NUMBERS = "font-mono text-[12.5px] tabular-nums";
const MENU_ITEM = "cursor-pointer rounded-[8px] px-2 py-1.5 text-sm font-medium";

type Tab = "all" | "own" | "hidden";

export function ExercisesView({ data }: { data: ExercisesData }) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const { today, profile, templates, setsHistory, draftSets } = data;

  const [tab, setTab] = useState<Tab>("all");
  const [muscleGroup, setMuscleGroup] = useState("Wszystkie");
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState<{ item: CatalogItem; used: boolean } | { item: null } | null>(null);
  // A left screen stays in <Activity> with its state, so close the dialog here
  useLayoutEffect(() => () => setDialog(null), []);

  const deferred = useDeferredDelete<{ id: string }>({
    delayMs: 6000,
    commit: async ({ id }) => {
      try {
        return await deleteExercise(id);
      } finally {
        router.refresh();
      }
    },
  });

  const rows = useMemo(() => {
    const dayText = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}${d.slice(0, 4) === today.slice(0, 4) ? "" : `.${d.slice(0, 4)}`}`;
    return exerciseCatalog(data.exercises).map((c) => {
      const itsHistory = c.id === null ? [] : setsHistory.filter((h) => h.sets.some((s) => s.exercise_id === c.id));
      const sessions = c.id === null ? [] : exerciseSessions(itsHistory, c.id, c.kind, profile.weightKg);
      const lastDay = sessions.at(-1)?.day ?? null;
      return {
        c,
        last: lastDay,
        lastText: lastDay ? dayText(lastDay) : "—",
        record: bestSet(sessions, c.kind) ?? "—",
        templates: templates.filter((t) => c.id !== null && t.items.some((i) => i.exercise_id === c.id)).map((t) => t.name),
        locked: [...itsHistory.flatMap((h) => h.sets), ...draftSets].some((s) => s.exercise_id === c.id && s.done),
        used: itsHistory.length > 0 || draftSets.some((s) => s.exercise_id === c.id),
      };
    });
  }, [data.exercises, setsHistory, draftSets, templates, profile.weightKg, today]);

  const deleting = new Set(deferred.hidden.map((j) => j.id));
  const all = rows.filter((r) => r.c.id === null || !deleting.has(r.c.id));
  const visible = all.filter((r) => !r.c.hidden);
  const hidden = all.filter((r) => r.c.hidden);
  const own = visible.filter((r) => r.c.own);
  // The tab disappears after the last hidden exercise is restored
  const selected = tab === "hidden" && hidden.length === 0 ? "all" : tab;
  const query = plainText(q.trim());
  const list = (selected === "hidden" ? hidden : selected === "own" ? own : visible).filter(
    (r) => (muscleGroup === "Wszystkie" || r.c.group === muscleGroup) && plainText(r.c.name).includes(query),
  );
  const nameFree = q.trim() !== "" && !all.some((r) => r.c.name.toLowerCase() === q.trim().toLowerCase());
  const month = today.slice(0, 7);
  const workouts = setsHistory.filter((h) => h.completed && h.startLocal.slice(0, 7) === month).length;

  const readoutItems: Readout[] = [
    { k: "Do wyboru", v: String(visible.length), u: "ćw.", sub: "", note: hidden.length > 0 ? `ukryte: ${hidden.length}` : "nic nie jest ukryte" },
    { k: "Moje", v: String(own.length), u: "ćw.", sub: "", note: "dodane przez Ciebie" },
    { k: "W szablonach", v: String(all.filter((r) => r.templates.length > 0).length), u: "ćw.", sub: "", note: plPlural(templates.length, "szablon", "szablony", "szablonów") },
    {
      k: `Trenowane ${month.endsWith("-09") ? "we" : "w"} ${locative(today)}`,
      v: String(all.filter((r) => r.last?.slice(0, 7) === month).length),
      u: "ćw.",
      sub: "",
      note: `${plPlural(workouts, "trening", "treningi", "treningów")} na siłowni`,
    },
  ];

  // One save at a time, undo makes the opposite change
  const inProgress = useRef(false);
  const [waiting, setWaiting] = useState(false);
  async function hide(c: CatalogItem, hidden: boolean) {
    if (inProgress.current) return;
    inProgress.current = true;
    setWaiting(true);
    const result = await setExerciseHidden(c.id ? { id: c.id } : { name: c.name }, hidden).catch(() => null);
    inProgress.current = false;
    setWaiting(false);
    if (!result?.ok) {
      toast.error(result?.message ?? SAVE_ERROR);
      return;
    }
    const { id } = result;
    undoToast(`${hidden ? "Ukryto" : "Przywrócono"} „${c.name}”`, () => setExerciseHidden({ id }, !hidden));
    router.refresh();
  }

  function afterSave(saved: CatalogItem, previous: CatalogItem | null, targets?: ExerciseTargets) {
    setDialog(null);
    const id = saved.id as string;
    const undo: () => Promise<ActionResult> = previous ? () => saveExercise({ ...exerciseInput(previous), id, ...(targets && { targets }) }) : () => deleteExercise(id);
    undoToast(previous ? `Zapisano „${saved.name}”` : `Dodano „${saved.name}” do Ćwiczeń`, undo);
    if (!previous) {
      setQ("");
      setTab("own");
      setMuscleGroup("Wszystkie");
    }
    router.refresh();
  }

  const newExercise = () => setDialog({ item: null });

  return (
    <div data-testid="exercises" className="flex min-w-0 flex-col">
      <ModuleHeader
        ask
        title="Ćwiczenia"
        webParent="Sport"
        webParentHref="/sport"
        webAction={
          <>
            <Button asChild variant="outline" className={BTN}>
              <Link href="/sport/szablony">Szablony</Link>
            </Button>
            <Button className="gap-1.5 px-4 has-[>svg]:px-4" onClick={newExercise}>
              <PlusIcon aria-hidden="true" className="size-[15px]" />
              Nowe ćwiczenie
            </Button>
          </>
        }
      />

      <div className="box-border flex w-full flex-col gap-9 px-7 pt-6 pb-10">
        <div className={ENTRANCE}>
          <span className="kk">:: 01 · Sport · ćwiczenia</span>
          <h2 className="m-0 mt-1.5 -mb-1 pb-1 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
            Ćwiczenia<span className="text-[#8a8a86]"> / {visible.length}</span>
          </h2>
          <p className="m-0 mt-1.5 max-w-[640px] text-sm leading-5 text-[#52525b]">Gotowe i własne w jednym miejscu. Z tej listy wybierasz ćwiczenia do szablonu i treningu.</p>
        </div>

        <div className={ENTRANCE} style={{ animationDelay: "30ms" }}>
          <SportReadouts goals={[]} month={readoutItems} label="Odczyty ćwiczeń" />
        </div>

        <Tabs asChild className="gap-0" value={selected} onValueChange={(v) => setTab(v as Tab)}>
          <section aria-labelledby="exercises-list" className={cn("rounded-[12px] border border-black/[.07] bg-white shadow-xs", ENTRANCE)} style={{ animationDelay: "60ms" }}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
              <div className="flex flex-wrap items-center gap-4">
                <h2 id="exercises-list" className="kk m-0 font-normal">
                  :: 02 · <b>Lista</b>
                </h2>
                <TabsList aria-label="Które ćwiczenia" className="h-8 gap-0 overflow-hidden rounded-md border border-black/10 bg-white p-0 shadow-xs group-data-[orientation=horizontal]/tabs:h-8">
                  {(
                    [
                      ["all", "Wszystkie", visible.length],
                      ["own", "Moje", own.length],
                      ...(hidden.length > 0 ? ([["hidden", "Ukryte", hidden.length]] as const) : []),
                    ] as const
                  ).map(([key, name, count]) => (
                    <TabsTrigger
                      key={key}
                      value={key}
                      className={cn(
                        SEG_ITEM,
                        "flex-none rounded-none border-0 border-l border-black/10 first:border-l-0 group-data-[variant=default]/tabs-list:data-[state=active]:shadow-none data-[state=active]:bg-black/[.06] data-[state=active]:text-[#18181b]",
                      )}
                    >
                      {name}
                      <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{count}</span>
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
              value={muscleGroup}
              onValueChange={(v) => v && setMuscleGroup(v)}
              spacing={1.5}
              className="w-full flex-wrap border-b border-black/[.07] px-6 py-3"
            >
              {["Wszystkie", ...MUSCLE_GROUPS].map((p) => (
                <ToggleGroupItem key={p} value={p} className={CHIP}>
                  {p}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>

            <TabsContent value={selected} tabIndex={-1}>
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
                  {list.map(({ c, lastText, record, templates, locked, used }) => (
                    <tr key={c.id ?? c.name} aria-label={c.name} className="hover:bg-[#fcfcfb]">
                      <td className={TD}>
                        <span className="flex items-center gap-2.5">
                          <ExerciseIcon name={c.name} group={c.group} />
                          {/* A built-in exercise that nobody has used yet has no page of its own */}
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
                      <td className={cn(TD, NUMBERS)}>{lastText}</td>
                      <td className={cn(TD, NUMBERS)}>{record}</td>
                      {/* A long list of templates is cut instead of stretching the table */}
                      <td className={cn(TD, "max-w-[320px] truncate text-[#52525b]")} title={templates.join(", ") || undefined}>
                        {templates.join(", ") || "—"}
                      </td>
                      <td className={TD}>
                        <span className="flex items-center justify-end gap-1.5">
                          {c.hidden ? (
                            <Button variant="outline" size="sm" className="border-black/10 bg-white text-[13.5px]" aria-label={`Przywróć: ${c.name}`} disabled={waiting} onClick={() => void hide(c, false)}>
                              Przywróć
                            </Button>
                          ) : (
                            <>
                              <Button variant="outline" size="sm" className="border-black/10 bg-white text-[13.5px]" aria-label={`Edytuj: ${c.name}`} onClick={() => setDialog({ item: c, used: locked })}>
                                Edytuj
                              </Button>
                              <DropdownMenu modal={false}>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="icon-sm" aria-label={`Opcje: ${c.name}`} disabled={waiting}>
                                    <MoreHorizontal aria-hidden="true" className="size-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" sideOffset={6} className="w-[260px] rounded-[12px] border-black/10 p-1.5 shadow-lg">
                                  {c.id && (
                                    <>
                                      <DropdownMenuItem asChild className={MENU_ITEM}>
                                        <Link href={`/sport/cwiczenia/${c.id}`}>Historia i rekordy</Link>
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                    </>
                                  )}
                                  {c.own && c.id && !used && templates.length === 0 ? (
                                    <DropdownMenuItem className={cn(MENU_ITEM, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => deferred.schedule({ id: c.id as string }, `Usunięto „${c.name}”`)}>
                                      Usuń
                                    </DropdownMenuItem>
                                  ) : (
                                    <DropdownMenuItem className={MENU_ITEM} onSelect={() => void hide(c, true)}>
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
              {list.length === 0 && (
                <p className="m-0 border-t border-black/[.07] px-6 py-4 text-[13px] leading-[18px] text-[#52525b]">{q.trim() ? `Nic nie pasuje do „${q.trim()}”.` : "Brak ćwiczeń w tej grupie."}</p>
              )}
            </TabsContent>
            <button
              type="button"
              onClick={newExercise}
              className="flex h-12 w-full cursor-pointer items-center gap-2.5 rounded-b-[12px] border-0 border-t border-dashed border-black/[.14] bg-transparent px-6 text-left text-sm text-[#18181b] outline-none hover:bg-[#f6faf7] focus-visible:shadow-focus-inset"
            >
              <PlusIcon aria-hidden="true" className="size-4 text-[#3f7350]" />
              <b className="font-medium">{nameFree ? `Utwórz „${q.trim()}”` : "Nowe ćwiczenie"}</b>
              <span className="kk">partia, sprzęt i sposób mierzenia</span>
            </button>
          </section>
        </Tabs>
      </div>

      {dialog && (
        <ExerciseDialog
          {...dialog}
          name={nameFree ? q.trim() : ""}
          group={muscleGroup === "Wszystkie" ? "" : muscleGroup}
          catalog={all.map((r) => r.c)}
          flush={deferred.flush}
          onSaved={afterSave}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
