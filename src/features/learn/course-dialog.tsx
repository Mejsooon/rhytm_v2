"use client";

// Okno kursu (CMLearnCourses, fx): nowy kurs z listą lekcji i blokami w Kalendarzu oraz edycja danych kursu.
import { useRef, useState } from "react";

import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { plPlural } from "@/features/sport/model";
import { DateField, FERR, FLD, POLE, SEG, SportDialog, SwitchRow, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { BlocksForm, blocksPlan, blocksValue, ID_DNI, ID_GODZINY, type BlocksValue } from "./blocks-form";
import { addCourse, loadStudyBusy, undoCourse, type CourseResult } from "./course-actions";
import { cleanLessons, planLabel, suggestPlan, type BusySlot, type CourseChange } from "./course-model";
import { LINK } from "./courses-side";
import { CHIP_OKNA, ETYKIETA } from "./genres-dialog";
import { ID_LISTY, LessonListField, LIMIT_LEKCJI } from "./lesson-list-field";
import { courseInitials, PLATFORM_ICON, PLATFORMS, type Course, type LearnData, type Platform } from "./model";

const STATUS = {
  plan: { label: "Planowany", kolor: "bg-[#f4f4f5] text-[#52525b]" },
  active: { label: "W trakcie", kolor: "bg-[#eef2fd] text-[#2643a8]" },
  fin: { label: "Ukończony", kolor: "bg-[#ecf5ee] text-[#2f5239]" },
};
const cyfry = (s: string) => s.replace(/\D/g, "").slice(0, 4);

export function CourseDialog({
  data,
  course,
  onClose,
  onChange,
  onAdded,
}: {
  data: LearnData;
  // null = nowy
  course: Course | null;
  onClose: () => void;
  // Zapis edycji przez useCourseActions: kolejka kursu, toast z „Cofnij” i komunikat o błędzie
  onChange: (c: Course, ch: CourseChange, tekst: string) => Promise<CourseResult | null>;
  onAdded?: (id: string, status: "plan" | "active") => void;
}) {
  const [nazwa, setNazwa] = useState(course?.title ?? "");
  const [platforma, setPlatforma] = useState<Platform>(course?.platform ?? "Udemy");
  const [liczba, setLiczba] = useState("");
  const [zLista, setZLista] = useState(false);
  const [lista, setLista] = useState("");
  const [dlugosc, setDlugosc] = useState(String(course?.lessonMin ?? 30));
  const [termin, setTermin] = useState<IsoDate | null>(course?.due ?? null);
  const [status, setStatus] = useState<"plan" | "active">("plan");
  const [zBlokami, setZBlokami] = useState(false);
  // Termin z makiety do czasu odpowiedzi Kalendarza
  const [bloki, setBloki] = useState<BlocksValue>({ days: [2, 4], time: "19:00", durationMin: 45 });
  const [zajete, setZajete] = useState<BusySlot[] | null>(null);
  // Spóźniona podpowiedź nie zmienia terminu, który użytkownik już wybrał
  const wybranyTermin = useRef(false);
  const pytanie = useRef(false);
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, zapisz: wyslij } = useSave();
  const undoToast = useUndoToast();

  const tytul = nazwa.trim();
  const zListy = zLista ? cleanLessons(lista) : [];
  const ile = course ? course.lessons.length : zLista ? zListy.length : Number(liczba);
  const ileOk = ile >= 1 && ile <= LIMIT_LEKCJI;
  const minuty = Number(dlugosc);
  const plan = zBlokami ? blocksPlan(bloki) : null;

  async function przelaczBloki(wlacz: boolean) {
    setZBlokami(wlacz);
    if (!wlacz || zajete || pytanie.current) return;
    pytanie.current = true;
    const w = await loadStudyBusy().catch(() => null);
    pytanie.current = false;
    if (!w?.ok) return;
    setZajete(w.busy);
    if (!wybranyTermin.current) setBloki(blocksValue(suggestPlan(w.busy, data.today)));
  }

  const bledy = {
    nazwa: tytul === "",
    liczba: !ileOk && !zLista,
    dlugosc: minuty < 5 || minuty > 480,
    lista: !ileOk && zLista,
    dni: zBlokami && bloki.days.length === 0,
    godzina: zBlokami && plan === null && bloki.days.length > 0,
  };
  const zle = (pole: keyof typeof bledy) => proba && bledy[pole];

  async function zapisz() {
    setProba(true);
    if (bledy.nazwa) return document.getElementById("ku-nazwa")?.focus();
    if (bledy.liczba) return document.getElementById("ku-liczba")?.focus();
    if (bledy.dlugosc) return document.getElementById("ku-dlugosc")?.focus();
    if (bledy.lista) return document.getElementById(ID_LISTY)?.focus();
    if (bledy.dni) return document.getElementById(ID_DNI)?.querySelector("button")?.focus();
    if (bledy.godzina) return document.getElementById(ID_GODZINY)?.focus();
    setBlad("");
    const dane = { title: tytul, platform: platforma, lessonMin: minuty, due: termin };

    if (course) {
      // Błąd pokazuje już onChange
      const w = await wyslij(async () => (await onChange(course, { kind: "details", ...dane }, `Zapisano „${tytul}”`)) ?? { ok: false as const });
      if (w?.ok) onClose();
      return;
    }
    const w = await wyslij(() => addCourse({ ...dane, lessons: zLista ? zListy : Array.from({ length: ile }, () => ""), status, plan }));
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    const { id, undo } = "id" in w ? w : {};
    const opisBlokow = plan ? ` · bloki: ${planLabel(plan, data.clock)}${status === "plan" ? ", od startu kursu" : ""}` : "";
    undoToast(`Dodano kurs „${tytul}”${opisBlokow}`, undo === undefined ? undefined : () => undoCourse(undo));
    if (id !== undefined) onAdded?.(id, status);
    onClose();
  }

  const odznaka = STATUS[course?.status ?? status];

  return (
    <SportDialog
      title={course ? "Edytuj kurs" : "Dodaj kurs"}
      description="Postęp liczymy w lekcjach, czas nauki z lekcji i bloków w Kalendarzu."
      pending={pending}
      onClose={onClose}
      info={
        blad && (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[260px]")}>
            {blad}
          </p>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          {course ? "Zapisz zmiany" : "Dodaj kurs"}
        </Button>
      }
    >
      {/* Enter w każdym polu jednoliniowym zapisuje, także w bloku nauki */}
      <div
        role="presentation"
        className="contents"
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target instanceof HTMLInputElement) void zapisz();
        }}
      >
        <div className={cn(FLD, "flex-none")}>
          <label htmlFor="ku-nazwa" className={ETYKIETA}>
            Nazwa kursu
          </label>
          <Input
            id="ku-nazwa"
            autoComplete="off"
            maxLength={120}
            placeholder="np. Python od podstaw"
            value={nazwa}
            aria-invalid={zle("nazwa")}
            aria-describedby={zle("nazwa") ? "ku-nazwa-blad" : undefined}
            onChange={(e) => setNazwa(e.target.value)}
            className={cn(POLE, "font-sans")}
          />
          {zle("nazwa") && (
            <span id="ku-nazwa-blad" role="alert" className={FERR}>
              Wpisz nazwę kursu.
            </span>
          )}
        </div>

        <div className={cn(FLD, "flex-none")}>
          <span className={ETYKIETA}>Platforma</span>
          <ToggleGroup
            type="single"
            aria-label="Platforma"
            value={platforma}
            onValueChange={(v) => v && setPlatforma(v as Platform)}
            spacing={1.5}
            className="w-full flex-wrap"
          >
            {PLATFORMS.map((p) => (
              <ToggleGroupItem key={p} value={p} className={cn(CHIP_OKNA, "group/p gap-1.5")}>
                <i
                  aria-hidden="true"
                  className="size-2 flex-none rounded-[2px] group-data-[state=on]/p:shadow-[0_0_0_1.5px_#fff]"
                  style={{ background: PLATFORM_ICON[p].color }}
                />
                {p}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div className={cn("grid flex-none items-start gap-4", course ? "grid-cols-2" : "grid-cols-3")}>
          {!course && (
            <div className={FLD}>
              <label htmlFor="ku-liczba" className={ETYKIETA}>
                Liczba lekcji
              </label>
              <Input
                id="ku-liczba"
                inputMode="numeric"
                autoComplete="off"
                placeholder="np. 20"
                disabled={zLista}
                value={zLista ? zListy.length || "" : liczba}
                aria-invalid={zle("liczba")}
                aria-describedby={zle("liczba") ? "ku-liczba-blad" : undefined}
                onChange={(e) => setLiczba(cyfry(e.target.value))}
                className={cn(POLE, "font-sans disabled:bg-[#f4f4f5] disabled:text-muted-foreground disabled:opacity-100 disabled:shadow-none")}
              />
              {zle("liczba") && (
                <span id="ku-liczba-blad" role="alert" className={FERR}>
                  Podaj liczbę od 1 do 500.
                </span>
              )}
            </div>
          )}
          <div className={FLD}>
            <label htmlFor="ku-dlugosc" className={ETYKIETA}>
              Długość lekcji
            </label>
            <span className="relative block">
              <Input
                id="ku-dlugosc"
                inputMode="numeric"
                autoComplete="off"
                placeholder="np. 30"
                value={dlugosc}
                aria-invalid={zle("dlugosc")}
                aria-describedby={zle("dlugosc") ? "ku-dlugosc-blad" : undefined}
                onChange={(e) => setDlugosc(cyfry(e.target.value))}
                className={cn(POLE, "pr-10 font-sans")}
              />
              <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">
                min
              </span>
            </span>
            {zle("dlugosc") && (
              <span id="ku-dlugosc-blad" role="alert" className={FERR}>
                Podaj od 5 do 480 minut.
              </span>
            )}
          </div>
          <div className={FLD}>
            <span className="flex items-baseline justify-between gap-2">
              <span className={cn(ETYKIETA, "whitespace-nowrap")}>
                Ukończ do
                {termin === null && <span className="text-[#18181b]"> opcjonalnie</span>}
              </span>
              {termin !== null && (
                <button type="button" aria-label="Wyczyść „Ukończ do”" className={cn(LINK, "text-xs leading-4")} onClick={() => setTermin(null)}>
                  Wyczyść
                </button>
              )}
            </span>
            {/* Miniony termin edytowanego kursu może zostać, nowego nie da się wybrać */}
            <DateField value={termin} onChange={setTermin} today={data.today} weekStart={data.weekStart} min={data.today} shortcuts={[]} />
          </div>
        </div>

        {!course && (
          <>
            {zLista ? (
              <>
                <div className="flex flex-none items-baseline justify-between gap-3">
                  <span className={ETYKIETA}>Lista lekcji</span>
                  <button
                    type="button"
                    className={LINK}
                    onClick={() => {
                      if (zListy.length > 0) setLiczba(String(zListy.length));
                      setZLista(false);
                    }}
                  >
                    Podam samą liczbę
                  </button>
                </div>
                <LessonListField value={lista} onChange={setLista} tried={proba} />
              </>
            ) : (
              <button type="button" className={cn(LINK, "flex-none self-start leading-5")} onClick={() => setZLista(true)}>
                Wklej listę lekcji
              </button>
            )}

            <div className={cn(FLD, "flex-none")}>
              <span className={ETYKIETA}>Status</span>
              <ToggleGroup type="single" variant="outline" aria-label="Status" value={status} onValueChange={(v) => v && setStatus(v as "plan" | "active")}>
                <ToggleGroupItem value="plan" className={SEG}>
                  Planowany
                </ToggleGroupItem>
                <ToggleGroupItem value="active" className={SEG}>
                  Zaczynam teraz
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <SwitchRow
              label="Zaplanuj bloki nauki w Kalendarzu"
              hint="Blok cykliczny z nazwą kursu, kategoria Kursy"
              checked={zBlokami}
              onChange={(v) => void przelaczBloki(v)}
            />
            {zBlokami && (
              <BlocksForm
                value={bloki}
                onChange={(v) => {
                  wybranyTermin.current = true;
                  setBloki(v);
                }}
                busy={zajete}
                tried={proba}
                today={data.today}
                nowMin={data.nowMin}
                clock={data.clock}
                weekStart={data.weekStart}
                starts={status === "active" ? "now" : "later"}
              />
            )}
          </>
        )}

        <div className={cn(FLD, "flex-none")}>
          <span className={ETYKIETA}>Podgląd wiersza</span>
          <div role="group" aria-label="Podgląd wiersza" className="flex items-center gap-3 rounded-[8px] border border-black/[.07] bg-[#fafaf8] p-3">
            <span
              aria-hidden="true"
              className="grid size-9 flex-none place-items-center rounded-md text-[13px] font-bold tracking-[-.02em] text-white"
              style={{ background: PLATFORM_ICON[platforma].color }}
            >
              {courseInitials({ platform: platforma, title: tytul })}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="truncate font-semibold">{tytul || "Nazwa kursu"}</b>
              <span className="truncate text-xs leading-4 text-[#52525b]">
                {`${platforma} · ${ileOk ? plPlural(ile, "lekcja", "lekcje", "lekcji") : "? lekcji"}${termin ? ` · do ${formatDatePl(termin)}` : ""}`}
              </span>
            </span>
            <span className={cn("inline-flex h-6 flex-none items-center gap-1.5 rounded-md px-[9px] text-xs font-medium", odznaka.kolor)}>
              <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
              {odznaka.label}
            </span>
          </div>
        </div>
      </div>
    </SportDialog>
  );
}
