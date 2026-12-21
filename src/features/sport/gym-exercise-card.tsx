"use client";

// Fields keep the typed text until the server saves it; a failed save has "Ponów"
import { Fragment, useId } from "react";
import Link from "next/link";
import { MoreHorizontal, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { CatalogItem } from "./library";
import type { WorkoutData } from "./load-sport";
import {
  EXERCISE_KINDS,
  firstReps,
  formatDuration,
  formatKg,
  formatSet,
  previousSets,
  SET_TYPES,
  setLabels,
  type GymSetRow,
} from "./model";
import { INPUT } from "./sport-dialog";
import { isTempId, type DraftField, type GymExercise, type GymStore } from "./use-gym-store";

const BTN_S = "h-8 border-black/10 bg-white px-3 text-[13.5px] hover:bg-[#f6f6f6] hover:text-foreground has-[>svg]:px-3";
const BADGE = "inline-flex h-5 items-center gap-1.5 rounded-[4px] px-2 text-xs font-medium whitespace-nowrap";
const TH = "h-9 px-2 text-left text-[13px] font-medium text-muted-foreground";
const MENU_ITEM = "cursor-pointer rounded-[8px] px-2 py-1.5 text-sm font-medium";
const TYPE_COLOR: Record<string, string> = {
  W: "border-[#ecd77d] bg-[#fdf4d7] text-[#7a5a06]",
  D: "border-[#c9d5f7] bg-[#eef2fd] text-[#2643a8]",
  F: "border-[#f5c9c5] bg-[#fdecec] text-[#b42318]",
};
const UNIT: Record<DraftField, string> = { kg: "kg", reps: "powt.", time: "m:ss", km: "km" };

function Unsaved({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <span role="alert" className="inline-flex items-center gap-2 text-xs text-[#b42318]">
      {what}
      <button
        type="button"
        onClick={onRetry}
        className="cursor-pointer rounded-sm border-0 bg-transparent p-0 text-xs font-medium text-[#b42318] underline outline-none focus-visible:shadow-focus"
      >
        Ponów
      </button>
    </span>
  );
}

export function ExerciseCard({
  data,
  store,
  exercise,
  index,
  meta,
  record,
  onEdit,
  className,
}: {
  data: WorkoutData;
  store: GymStore;
  exercise: GymExercise;
  index: number;
  meta: CatalogItem | undefined;
  record: boolean;
  onEdit: () => void;
  className?: string;
}) {
  const headerId = useId();
  const { id, name, kind, sets } = exercise;
  const isNew = isTempId(id);
  const kindInfo = EXERCISE_KINDS[kind];
  const previous = previousSets(data.history, data.session.id, id);
  const templateItem = data.templateItems.find((i) => i.exercise_id === id);
  const plannedReps = firstReps(templateItem?.reps_text ?? "");
  const labels = setLabels(sets);
  const filled = sets.filter((s) => s.done).length;
  const fieldA: DraftField | null = kind === "dist" ? "km" : kindInfo.a ? "kg" : null;
  const fieldB: DraftField = kind === "dist" || kind === "dur" ? "time" : "reps";

  function renderField(s: GymSetRow, field: DraftField, label: string, p: GymSetRow | undefined) {
    const valueOf = (x: GymSetRow | undefined) =>
      ({
        kg: x?.weight_kg == null ? "" : formatKg(x.weight_kg),
        reps: x?.reps == null ? "" : String(x.reps),
        time: x?.duration_s == null ? "" : formatDuration(x.duration_s),
        km: x?.distance_km == null ? "" : formatKg(x.distance_km),
      })[field];
    const fieldName = {
      kg: exercise.bodyweight ? "dociążenie (kg)" : "ciężar",
      reps: "powtórzenia",
      time: "czas",
      km: "dystans (km)",
    }[field];
    const text = store.drafts.get(s.id)?.[field];
    return (
      <Input
        inputMode={field === "time" ? "text" : field === "reps" ? "numeric" : "decimal"}
        autoComplete="off"
        aria-label={`${label}, ${fieldName}`}
        aria-invalid={store.isInvalid(s.id, field) || (store.failed.has(s.id) && text !== undefined)}
        placeholder={valueOf(p) || (field === "reps" && plannedReps !== null ? String(plannedReps) : field === "kg" && kind === "wbw" ? "+kg" : UNIT[field])}
        disabled={isTempId(s.id)}
        value={text ?? valueOf(s)}
        onChange={(e) => store.setDraft(s.id, field, e.target.value)}
        onBlur={() => void store.commitSet(s.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        className={cn(INPUT, "ml-auto h-[30px] w-[84px] text-right text-[13px] placeholder:font-normal placeholder:text-[#737373] placeholder:italic md:text-[13px]")}
      />
    );
  }

  return (
    <section
      aria-labelledby={headerId}
      className={cn("rounded-[12px] border border-black/[.07] bg-white shadow-xs", className)}
      style={{ animationDelay: `${120 + index * 50}ms` }}
    >
      <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
        <span className="kk-13 flex min-w-0 items-baseline whitespace-pre">
          {`:: ${String(index + 2).padStart(2, "0")} · `}
          <b id={headerId} className="min-w-0 truncate font-sans text-[15px] leading-5 tracking-[-.01em] normal-case">
            {isNew ? (
              name
            ) : (
              <Link href={`/sport/cwiczenia/${id}`} className="rounded-sm text-foreground no-underline outline-none hover:underline focus-visible:shadow-focus">
                {name}
              </Link>
            )}
          </b>
          <span className="ml-[1ch] min-w-0 shrink-[3] truncate">
            {meta && `· ${[meta.group, meta.equipment.toLowerCase()].filter(Boolean).join(" · ")}`}
            {templateItem && `${meta ? " " : ""}· plan ${templateItem.sets_count} × ${templateItem.reps_text}`}
          </span>
        </span>
        <span className="flex flex-none items-center gap-2">
          {record && <span className={cn(BADGE, "bg-[#fdf4d7] text-[#7a5a06]")}>nowy rekord</span>}
          {filled === sets.length && (
            <span className={cn(BADGE, "bg-[#ecf5ee] text-[#2f5239] before:size-1.5 before:rounded-[2px] before:bg-current")}>wpisane</span>
          )}
          <span className="kk-12">{`${filled}/${sets.length}`}</span>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              {/* A set without an id from the server would come back to the screen after the exercise is removed */}
              <Button variant="ghost" size="icon-sm" aria-label={`Opcje ćwiczenia ${name}`} disabled={isNew || sets.some((s) => isTempId(s.id))}>
                <MoreHorizontal aria-hidden="true" className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={6} className="w-[210px] rounded-[12px] border-black/10 p-1.5 shadow-lg">
              <DropdownMenuItem asChild className={MENU_ITEM}>
                <Link href={`/sport/cwiczenia/${id}`}>Historia i rekordy</Link>
              </DropdownMenuItem>
              <DropdownMenuItem className={MENU_ITEM} onSelect={onEdit}>
                Edytuj ćwiczenie
              </DropdownMenuItem>
              <DropdownMenuItem className={MENU_ITEM} disabled={index === 0} onSelect={() => void store.moveUp(id)}>
                Przesuń wyżej
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className={cn(MENU_ITEM, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => store.removeExercise(exercise)}>
                Usuń z treningu
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-x-10 px-6 pt-3 pb-1">
        <div className="min-w-0">
          <table className="w-full table-fixed border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col" className={cn(TH, "w-[72px] pl-0")}>
                  Seria
                </th>
                <th scope="col" className={TH}>
                  Poprzednio
                </th>
                <th scope="col" className={cn(TH, "w-[150px] text-right")}>
                  {kindInfo.a ?? "Ciężar"}
                </th>
                <th scope="col" className={cn(TH, "w-[150px] text-right")}>
                  {kindInfo.b}
                </th>
                <th scope="col" className={cn(TH, "w-16 pr-0")}>
                  <span className="sr-only">Usuń</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sets.map((s, j) => {
                const label = `${name}, seria ${labels[j]}`;
                const p = previous[j];
                const previousResult = p ? formatSet(p, kind) : null;
                const previousText = exercise.bodyweight ? (previousResult?.replace(/^(\d+) powt\.$/, "mc × $1") ?? null) : previousResult;
                const typeIndex = SET_TYPES.findIndex((t) => t.value === s.set_type);
                const waiting = isTempId(s.id);
                return (
                  <Fragment key={s.id}>
                    <tr className="border-t border-black/[.07] [&>td]:h-11">
                      <td className="pr-2">
                        <button
                          type="button"
                          disabled={waiting}
                          title="Typ serii: kliknij, żeby zmienić"
                          aria-label={`${label}, typ: ${SET_TYPES[typeIndex]?.name ?? "robocza"}, kliknij, żeby zmienić`}
                          onClick={() => void store.setType(s.id, SET_TYPES[(typeIndex + 1) % SET_TYPES.length].value)}
                          className={cn(
                            "grid h-6 w-7 cursor-pointer place-items-center rounded-[4px] border border-black/10 bg-white p-0 text-xs font-medium text-[#3f3f46] tabular-nums outline-none focus-visible:shadow-focus",
                            TYPE_COLOR[s.set_type],
                          )}
                        >
                          {labels[j]}
                        </button>
                      </td>
                      <td className="px-2">
                        <button
                          type="button"
                          disabled={!previousText || waiting}
                          title="Skopiuj poprzednią serię"
                          aria-label={previousText ? `Wpisz poprzedni wynik ${previousText} do: ${label}` : `${label}, brak poprzedniego wyniku`}
                          onClick={() => store.copyPrevious(s.id, p, kind)}
                          className="-ml-1.5 rounded-[6px] border-0 bg-transparent px-1.5 py-1 text-[12.5px] leading-5 text-muted-foreground tabular-nums outline-none enabled:cursor-pointer enabled:hover:bg-[#f4f4f5] enabled:hover:text-[#18181b] focus-visible:shadow-focus"
                        >
                          {previousText ?? "—"}
                        </button>
                      </td>
                      <td className="px-2 text-right">
                        {fieldA ? renderField(s, fieldA, label, p) : <span className="font-mono text-[12.5px] text-muted-foreground">{kind === "bw" ? "masa ciała" : "—"}</span>}
                      </td>
                      <td className="px-2">{renderField(s, fieldB, label, p)}</td>
                      <td className="text-right">
                        <Button variant="ghost" size="icon-sm" aria-label={`Usuń: ${label}`} disabled={waiting || isNew} onClick={() => store.deleteSet(s.id)}>
                          <Trash2 aria-hidden="true" className="size-3.5" />
                        </Button>
                      </td>
                    </tr>
                    {store.failed.has(s.id) && (
                      <tr>
                        <td colSpan={5} className="pb-2 text-right">
                          <Unsaved what="Ta seria się nie zapisała." onRetry={() => void store.commitSet(s.id)} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          {exercise.bodyweight && data.profile.weightKg === null && (
            <p className="m-0 py-1.5 text-xs text-muted-foreground">
              Uzupełnij wagę w{" "}
              <Link href="/ustawienia/ogolne" className="text-foreground underline">
                profilu
              </Link>
              , żeby liczyć objętość i rekordy.
            </p>
          )}
        </div>
        <div className="pt-2">
          <Input
            aria-label={`Notatka: ${name}`}
            placeholder="Dodaj notatkę do ćwiczenia…"
            maxLength={500}
            disabled={isNew}
            aria-invalid={store.failed.has(id)}
            value={store.noteOf(id)}
            onChange={(e) => store.setNote(id, e.target.value)}
            onBlur={() => void store.commitNote(id)}
            className={cn(INPUT, "h-8 border-black/[.07] bg-[#fafafa] font-sans text-[13px] md:text-[13px]")}
          />
          {store.failed.has(id) && <Unsaved what="Notatka się nie zapisała." onRetry={() => void store.commitNote(id)} />}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-black/[.07] px-6 py-3">
        <Button variant="outline" className={BTN_S} disabled={isNew} onClick={() => void store.addSet(id)}>
          <Plus aria-hidden="true" className="size-3.5" />
          Dodaj serię
        </Button>
        <span className="kk-12">{`${filled} z ${sets.length} serii`}</span>
      </div>
    </section>
  );
}
