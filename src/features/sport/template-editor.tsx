"use client";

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
import { SAVE_ERROR } from "./sport-dialog";
import { SportReadouts } from "./sport-readouts";
import { plainText } from "./sport-table-model";
import type { Readout } from "./stats-model";

export type TemplateEditorData = {
  profile: SportProfile;
  exercises: ExerciseRow[];
  template: TemplateWithItems | null; // null = new template
  used: string[]; // custom exercises with completed sets (measurement locked)
};

type Row = {
  key: string;
  name: string;
  sets: number;
  reps: string;
  rest: string; // "m:ss" typed by hand
};

const DAYS = ["pn", "wt", "śr", "cz", "pt", "sb", "nd"]; // index + 1 = day in weekdays
const FULL_DAYS = ["poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"];
const DEFAULT_TIME = "17:00";
const CARD = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const HEADER = "flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4";
const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
// Cells of the exercise table have 12 px at the sides (24 px in the header), like .sx-tt.et in the mockup
const TD = "border-t border-black/[.07] px-3 py-1.5 align-middle";
const INPUT =
  "h-8 w-24 rounded-md border border-black/10 bg-white px-2.5 font-mono text-[13px] tabular-nums shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-[#d92d20] aria-invalid:shadow-[0_0_0_3px_rgba(217,45,32,.12)]";
const STEP = "inline-flex h-8 w-7 cursor-pointer items-center justify-center border-0 bg-white text-[#52525b] outline-none hover:bg-[#f4f4f5] focus-visible:shadow-focus-inset";
const ICON = "size-7 text-[#52525b] disabled:opacity-35";

function initialState(template: TemplateWithItems | null) {
  return {
    name: template?.name ?? "",
    days: template ? [...template.weekdays] : [],
    startTime: template ? template.start_time.slice(0, 5) : DEFAULT_TIME,
    rows: (template?.items ?? []).map(
      (i): Row => ({ key: i.id, name: i.exerciseName, sets: i.sets_count, reps: i.reps_text, rest: formatRest(i.rest_s) }),
    ),
  };
}

export function TemplateEditor({
  data,
  plan = null,
}: {
  data: TemplateEditorData;
  // Parameters of the plan dialog we came from: after saving we return to it with the new template
  plan?: string | null;
}) {
  const router = useRouter();
  const { template, profile } = data;

  const [form, setForm] = useState(() => initialState(template));
  const [q, setQ] = useState("");
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const counter = useRef(0);
  const [dialog, setDialog] = useState<{ item: CatalogItem; restS: number } | { item: null; name: string } | null>(null);
  // Exercises saved in this editor, before fresh data arrives
  const [saved, setSaved] = useState<CatalogItem[]>([]);
  // Saving an exercise refreshes the screen data too, but the form must stay then
  const [keepForm, setKeepForm] = useState(false);
  useLayoutEffect(
    () => () => {
      setDialog(null);
      setKeepForm(false);
    },
    [],
  );
  const backHref = plan ? `/sport?${plan}` : "/sport/szablony";

  // Next 16 Activity keeps the state of the route: new server data (another visit) starts the form over
  const [source, setSource] = useState(data);
  if (data !== source) {
    setSource(data);
    setSaved([]);
    setKeepForm(false);
    if (!keepForm) {
      setForm(initialState(template));
      setQ("");
      setTried(false);
      setSaving(false);
      setError(null);
    }
  }

  const { name, days, startTime, rows } = form;
  const trimmedName = name.trim();
  const setCount = rows.reduce((a, r) => a + r.sets, 0);
  const badRest = rows.some((r) => parseRest(r.rest) === null);
  // Library order as in EXERCISE_LIBRARY (the most popular compound ones first), custom exercises after it
  const catalog = useMemo(() => {
    const order = new Map(EXERCISE_LIBRARY.map((l, i) => [l.name.toLowerCase(), i]));
    const rank = (n: string) => order.get(n.toLowerCase()) ?? order.size;
    const rest = exerciseCatalog(data.exercises).filter((p) => !saved.some((s) => s.id === p.id || s.name.toLowerCase() === p.name.toLowerCase()));
    return [...rest, ...saved].sort((a, b) => rank(a.name) - rank(b.name));
  }, [data.exercises, saved]);
  const find = (n: string) => catalog.find((p) => p.name.toLowerCase() === n.trim().toLowerCase());

  // Without exercises already added, up to 8 items (as in the mockup)
  const query = plainText(q.trim());
  const added = new Set(rows.map((r) => r.name.toLowerCase()));
  const library = catalog
    .filter((p) => !p.hidden && !added.has(p.name.toLowerCase()) && (query === "" || plainText(`${p.name} ${p.group}`).includes(query)))
    .slice(0, 8);
  // A taken name is not offered
  const newName = find(q) ? "" : q.trim();

  function add(p: CatalogItem) {
    counter.current += 1;
    const row = { key: `new-${counter.current}`, name: p.name, sets: 3, reps: EXERCISE_KINDS[p.kind].targetStart, rest: formatRest(p.restS ?? DEFAULT_REST_S) };
    setForm((f) => ({ ...f, rows: [...f.rows, row] }));
    setQ("");
  }

  function afterExerciseSave(saved: CatalogItem, previous: CatalogItem | null) {
    setDialog(null);
    setSaved((s) => [...s.filter((x) => x.id !== saved.id), saved]);
    if (!previous) {
      add(saved);
      toast(`Dodano „${saved.name}” do szablonu i do Ćwiczeń`);
      return;
    }
    // The row remembers the name, and another measurement replaces the set target too (in the database saving the
    // exercise does it)
    const targetChanged = EXERCISE_KINDS[previous.kind].target !== EXERCISE_KINDS[saved.kind].target;
    setForm((f) => ({
      ...f,
      rows: f.rows.map((r) => (r.name.toLowerCase() === previous.name.toLowerCase() ? { ...r, name: saved.name, ...(targetChanged && { reps: EXERCISE_KINDS[saved.kind].targetStart }) } : r)),
    }));
    toast(`Zapisano „${saved.name}”`);
  }

  function changeRow(i: number, patch: Partial<Row>) {
    setForm((f) => ({ ...f, rows: f.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  }

  function move(i: number, direction: -1 | 1) {
    const j = i + direction;
    if (j < 0 || j >= rows.length) return;
    setForm((f) => {
      const newRows = [...f.rows];
      [newRows[i], newRows[j]] = [newRows[j], newRows[i]];
      return { ...f, rows: newRows };
    });
  }

  async function save() {
    if (saving) return;
    if (trimmedName === "" || rows.length === 0 || badRest) {
      setTried(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await saveTemplate({
        ...(template ? { id: template.id } : {}),
        name: trimmedName,
        weekdays: [...days].sort((a, b) => a - b),
        startTime,
        items: rows.map((r) => ({ exerciseName: r.name, setsCount: r.sets, repsText: r.reps.trim(), restS: parseRest(r.rest) as number })),
      });
      if (result.ok) {
        toast(`${template ? "Zapisano" : "Dodano"} szablon „${trimmedName}”`);
        // The new template replaces in the address the one selected earlier in the plan dialog
        const backParams = new URLSearchParams(plan ?? "");
        if (result.id) backParams.set("szablon", result.id);
        router.push(plan ? `/sport?${backParams}` : backHref);
        return;
      }
      setError(result.message);
      showLimit(result);
    } catch {
      setError(SAVE_ERROR);
    }
    setSaving(false);
  }

  const readoutItems: Readout[] = [
    { k: "Ćwiczenia", v: String(rows.length), u: "ćw.", sub: "", note: "kolejność = kolejność w treningu" },
    {
      k: "Serie",
      v: String(setCount),
      u: "serii",
      sub: "",
      note: rows.length > 0 ? `śr. ${(setCount / rows.length).toFixed(1).replace(".", ",")} na ćwiczenie` : "dodaj ćwiczenia",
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
      note: days.length > 0 ? [...days].sort((a, b) => a - b).map((d) => DAYS[d - 1]).join(", ") : "bez dnia",
    },
  ];

  return (
    <div className="flex min-w-0 flex-col">
      <header data-ask-keep="" className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border bg-white px-8 py-2">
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
          <b className="min-w-0 truncate font-medium text-foreground">{trimmedName || "Nowy szablon"}</b>
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <NotificationBell />
          <Button asChild variant="outline" className="border-black/10 bg-white hover:bg-[#f4f4f5]">
            <Link href={backHref}>Anuluj</Link>
          </Button>
          <Button disabled={saving} onClick={() => void save()}>
            Zapisz szablon
          </Button>
        </div>
      </header>

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4 pb-4", ENTRANCE)}>
          <div className="min-w-0">
            <span className="kk">:: 01 · Sport · szablony · edycja</span>
            <h1 className="m-0 mt-1.5 -mb-1 truncate pb-1 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              {template ? `Edytuj: ${trimmedName}` : "Nowy szablon"}
            </h1>
            <p className="m-0 mt-1.5 max-w-[640px] text-sm leading-5 text-[#52525b]">
              {template
                ? `${template.last_used_at ? `ostatnio ${formatLastUsed(template.last_used_at, profile.timezone).replace(" ", ". ")}` : "jeszcze nieużywany"} · zmiany obejmą kolejne treningi`
                : "Nazwij szablon, wybierz dni i dodaj ćwiczenia."}
            </p>
          </div>
          {template && (
            <Button variant="ghost" className="text-[#b42318] hover:bg-[#fdecec] hover:text-[#b42318]" disabled={saving} onClick={() => router.push(`/sport/szablony?usun=${template.id}`)}>
              Usuń szablon
            </Button>
          )}
        </div>

        <div className={cn(ENTRANCE, "mb-4")} style={{ animationDelay: "30ms" }}>
          <SportReadouts goals={[]} month={readoutItems} label="Podsumowanie" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4">
          <div className="flex min-w-0 flex-col gap-4">
            <section aria-labelledby="ed-template" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "60ms" }}>
              <div className={HEADER}>
                <h2 id="ed-template" className="kk m-0 font-normal">
                  :: 02 · <b>Szablon</b> · nazwa i dni
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-4 px-6 py-4">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor="ed-name" className="kk">
                    Nazwa szablonu
                  </label>
                  <input
                    id="ed-name"
                    type="text"
                    value={name}
                    maxLength={60}
                    placeholder="np. Push"
                    aria-invalid={tried && trimmedName === "" ? true : undefined}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    className="h-9 w-full rounded-md border border-black/10 bg-white px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-[#d92d20] aria-invalid:shadow-[0_0_0_3px_rgba(217,45,32,.12)]"
                  />
                  {tried && trimmedName === "" && <span className="text-xs text-[#b42318]">Wpisz nazwę szablonu.</span>}
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                  <span className="kk">Dni w tygodniu</span>
                  <div role="group" aria-label="Dni w tygodniu" className="grid grid-cols-7 overflow-hidden rounded-md border border-black/10 bg-white">
                    {DAYS.map((label, i) => {
                      const day = i + 1;
                      const enabled = days.includes(day);
                      return (
                        <button
                          key={label}
                          type="button"
                          aria-pressed={enabled}
                          aria-label={FULL_DAYS[i]}
                          onClick={() => setForm((f) => ({ ...f, days: enabled ? f.days.filter((d) => d !== day) : [...f.days, day] }))}
                          className={cn(
                            "h-[34px] cursor-pointer border-0 border-l border-black/10 font-mono text-[11.5px] tracking-[.07em] uppercase outline-none first:border-l-0 focus-visible:shadow-focus-inset",
                            enabled ? "bg-[#3f7350] text-white" : "bg-white text-[#52525b] hover:bg-[#f4f4f5]",
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  {/* A start time makes sense only when the template plans workouts itself */}
                  {days.length > 0 && (
                    <span className="mt-1 inline-flex items-center gap-2 text-[13px] text-[#52525b]">
                      Start o
                      <TimePicker value={startTime} onChange={(v) => setForm((f) => ({ ...f, startTime: v }))} ariaLabel="Godzina startu" clock={profile.clock} />
                    </span>
                  )}
                </div>
              </div>
            </section>

            <section aria-labelledby="ed-exercises" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "90ms" }}>
              <div className={HEADER}>
                <h2 id="ed-exercises" className="kk m-0 font-normal">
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
                    const exercise = find(r.name);
                    const target = EXERCISE_KINDS[exercise?.kind ?? "wr"].target;
                    return (
                      <tr key={r.key} aria-label={r.name}>
                        <td className={cn(TD, "font-mono text-[12.5px] text-[#52525b] tabular-nums")}>{i + 1}</td>
                        <td className={TD}>
                          <span className="flex min-w-0 items-center gap-2.5">
                            <ExerciseIcon name={r.name} group={exercise?.group ?? "Inne"} />
                            <b className="min-w-0 leading-5 font-medium wrap-anywhere">{r.name}</b>
                          </span>
                        </td>
                        <td className={TD}>
                          <span className="inline-flex items-center overflow-hidden rounded-md border border-black/10 shadow-xs">
                            <button type="button" aria-label={`Mniej serii: ${r.name}`} className={STEP} onClick={() => changeRow(i, { sets: Math.max(1, r.sets - 1) })}>
                              <MinusIcon aria-hidden="true" className="size-3.5" />
                            </button>
                            <b data-testid={`sets-${r.name}`} className="min-w-[26px] text-center font-semibold tabular-nums">
                              {r.sets}
                            </b>
                            <button type="button" aria-label={`Więcej serii: ${r.name}`} className={STEP} onClick={() => changeRow(i, { sets: Math.min(10, r.sets + 1) })}>
                              <PlusIcon aria-hidden="true" className="size-3.5" />
                            </button>
                          </span>
                        </td>
                        <td className={TD}>
                          <span className="inline-flex items-center gap-2">
                            <input type="text" value={r.reps} maxLength={20} aria-label={`${target}: ${r.name}`} onChange={(e) => changeRow(i, { reps: e.target.value })} className={INPUT} />
                            <span className="kk">{target}</span>
                          </span>
                        </td>
                        <td className={TD}>
                          <input
                            type="text"
                            value={r.rest}
                            aria-label={`Przerwa: ${r.name}`}
                            aria-invalid={tried && parseRest(r.rest) === null ? true : undefined}
                            onChange={(e) => changeRow(i, { rest: e.target.value })}
                            className={INPUT}
                          />
                        </td>
                        <td className={TD}>
                          <span className="flex justify-end gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className={ICON}
                              aria-label={`Edytuj ćwiczenie: ${r.name}`}
                              title="Edytuj ćwiczenie"
                              disabled={!exercise}
                              onClick={() => exercise && setDialog({ item: exercise, restS: parseRest(r.rest) ?? DEFAULT_REST_S })}
                            >
                              <PencilIcon aria-hidden="true" className="size-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon-sm" className={ICON} aria-label={`Wyżej: ${r.name}`} disabled={i === 0} onClick={() => move(i, -1)}>
                              <ChevronUpIcon aria-hidden="true" className="size-4" />
                            </Button>
                            <Button variant="ghost" size="icon-sm" className={ICON} aria-label={`Niżej: ${r.name}`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                              <ChevronDownIcon aria-hidden="true" className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className={ICON}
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
              {tried && badRest && <p className="m-0 border-t border-black/[.07] px-6 py-2 text-xs text-[#b42318]">Przerwa w formacie m:ss, np. 2:00.</p>}
              {error && (
                <p role="alert" className="m-0 border-t border-black/[.07] px-6 py-2.5 text-[13px] text-[#b42318]">
                  {error}
                </p>
              )}
              <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] text-muted-foreground">
                Powtórzenia możesz wpisać jako zakres (8–10), czas jako 45 s albo 1:30. Przerwa w formacie m:ss, liczy się do szacowanego czasu.
              </p>
            </section>
          </div>

          <aside className="flex min-w-0 flex-col gap-4">
            <section aria-labelledby="ed-library" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "120ms" }}>
              <div className={HEADER}>
                <h2 id="ed-library" className="kk m-0 font-normal">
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
                      // The first one on the list; an exercise already in the template is not added again, and an
                      // unknown one opens the dialog
                      if (library[0]) add(library[0]);
                      else if (newName) setDialog({ item: null, name: newName });
                      else setQ("");
                    }}
                    className="w-full min-w-0 border-0 bg-transparent text-[13px] text-[#18181b] outline-none"
                  />
                </label>
              </div>
              <div className="flex flex-col gap-0.5 px-3.5 pt-2 pb-3.5">
                {library.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => add(p)}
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
                  label={newName ? `Utwórz „${newName}”` : "Nowe ćwiczenie"}
                  hint="podasz partię, sprzęt i pomiar"
                  hintClass="kk mt-0.5"
                  onClick={() => setDialog({ item: null, name: newName })}
                />
              </div>
            </section>
          </aside>
        </div>
      </div>
      {dialog && (
        <ExerciseDialog
          {...dialog}
          used={Boolean(dialog.item?.id && data.used.includes(dialog.item.id))}
          catalog={catalog}
          saveLabel="Dodaj do szablonu"
          flush={async () => {
            setKeepForm(true);
            return true;
          }}
          onSaved={afterExerciseSave}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
