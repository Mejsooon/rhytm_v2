"use client";

// Terminy kursu (CMLearnCourses, tf): formularz w panelu kursu, okno „Dodaj termin” z karty 05 i zapisy z „Cofnij”.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { hhmm, parseHour } from "@/features/sport/model";
import { BLAD_ZAPISU, DateField, FERR, FLD, POLE, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import type { ActionResult } from "@/lib/action-result";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { deleteTerm, restoreTerm, saveTerm, setTermDone, undoTerm } from "./course-actions";
import { CHIP_OKNA, ETYKIETA } from "./genres-dialog";
import { PLATFORM_ICON, type Course, type LearnData, type Term } from "./model";

type TermFields = Pick<Term, "name" | "date" | "startMin">;
// null = usunięty, cały termin = nowy albo przywrócony
type Zmiana = { nr: number; id: string; courseId: string; po: Term | Partial<TermFields & { done: boolean }> | null; gotowa: boolean };

export type TermActions = ReturnType<typeof useTermActions>;

// Zmiany terminów widać od razu, a zapisy jednego terminu idą po kolei. Nieudana znika, zapisana czeka na nowe dane.
export function useTermActions(data: LearnData) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const [stan, setStan] = useState<{ zrodlo: LearnData; zmiany: Zmiana[] }>({ zrodlo: data, zmiany: [] });
  let biezacy = stan;
  if (stan.zrodlo !== data) {
    biezacy = { zrodlo: data, zmiany: stan.zmiany.filter((z) => !z.gotowa) };
    setStan(biezacy);
  }
  const numer = useRef(0);
  const kolejka = useRef(new Map<string, Promise<unknown>>());

  const opis = (t: TermFields) =>
    `„${t.name}” · ${formatDatePl(t.date).slice(0, 5)}${t.startMin === null ? "" : `, ${formatClockTime(Math.floor(t.startMin / 60), t.startMin % 60, data.clock)}`}`;

  async function wyslij<T extends ActionResult>(t: Pick<Term, "id" | "courseId">, po: Zmiana["po"], akcja: () => Promise<T>) {
    const nr = ++numer.current;
    setStan((s) => ({ ...s, zmiany: [...s.zmiany, { nr, id: t.id, courseId: t.courseId, po, gotowa: false }] }));
    const zapis = (kolejka.current.get(t.id) ?? Promise.resolve()).then(akcja).catch(() => ({ ok: false as const, message: BLAD_ZAPISU }));
    kolejka.current.set(t.id, zapis);
    const w = await zapis;
    setStan((s) => ({ ...s, zmiany: w.ok ? s.zmiany.map((z) => (z.nr === nr ? { ...z, gotowa: true } : z)) : s.zmiany.filter((z) => z.nr !== nr) }));
    return w;
  }

  async function zToastem(t: Term, po: Zmiana["po"], akcja: () => Promise<ActionResult>, tekst: string, cofnij: () => Promise<ActionResult>) {
    const w = await wyslij(t, po, akcja);
    if (w.ok) return undoToast(tekst, cofnij);
    toast.error(w.message);
    router.refresh();
  }

  return {
    // Kursy z nałożonymi zmianami, terminy od najbliższego; tego samego dnia bez godziny na końcu
    apply: (courses: Course[]): Course[] =>
      courses.map((c) => ({
        ...c,
        terms: biezacy.zmiany
          .filter((z) => z.courseId === c.id)
          .reduce((lista, { id, po }) => {
            const stary = lista.find((t) => t.id === id);
            const reszta = lista.filter((t) => t.id !== id);
            if (po === null) return reszta;
            return stary ? [...reszta, { ...stary, ...po }] : "id" in po ? [...reszta, po] : lista;
          }, c.terms)
          .toSorted((a, b) => a.date.localeCompare(b.date) || (a.startMin ?? 1440) - (b.startMin ?? 1440)),
      })),

    // Błąd pokazuje formularz (zamknięty: toastem). `stary` null = nowy
    save: async (courseId: string, stary: Term | null, t: TermFields): Promise<ActionResult> => {
      if (!stary) {
        const w = await saveTerm({ id: null, courseId, ...t }).catch(() => ({ ok: false as const, message: BLAD_ZAPISU }));
        if (!w.ok) return w;
        const id = "id" in w ? w.id : undefined;
        if (id === undefined) return w;
        const nowy = { id, courseId, ...t, done: false };
        setStan((s) => ({ ...s, zmiany: [...s.zmiany, { nr: ++numer.current, id, courseId, po: nowy, gotowa: true }] }));
        undoToast(`Dodano termin ${opis(t)}`, () => wyslij(nowy, null, () => deleteTerm(id)));
        return w;
      }
      if (stary.name === t.name && stary.date === t.date && stary.startMin === t.startMin) return { ok: true };
      const w = await wyslij(stary, t, () => saveTerm({ id: stary.id, courseId, ...t }));
      if (!w.ok) return w;
      const przed = ("before" in w && w.before) || stary;
      undoToast(`Zapisano termin ${opis(t)}`, () =>
        wyslij(przed, { name: przed.name, date: przed.date, startMin: przed.startMin }, () => undoTerm(przed)),
      );
      return w;
    },

    setDone: (t: Term, done: boolean) =>
      void zToastem(t, { done }, () => setTermDone(t.id, done), `${done ? "Odhaczono" : "Cofnięto"} „${t.name}”`, () =>
        wyslij(t, { done: !done }, () => setTermDone(t.id, !done)),
      ),

    remove: (t: Term) => void zToastem(t, null, () => deleteTerm(t.id), `Usunięto termin „${t.name}”`, () => wyslij(t, t, () => restoreTerm(t.id))),
  };
}

const ID_FORMULARZA = "termin";

export function TermForm({
  value,
  data,
  onSave,
  onCancel,
}: {
  // null = nowy
  value: Term | null;
  data: Pick<LearnData, "today" | "weekStart">;
  onSave: (t: TermFields) => Promise<ActionResult>;
  // Bez niego przyciski ma okno: „Dodaj termin” to submit formularza ID_FORMULARZA
  onCancel?: () => void;
}) {
  const [nazwa, setNazwa] = useState(value?.name ?? "");
  const [data_, setData] = useState<IsoDate | null>(value?.date ?? null);
  const [godzina, setGodzina] = useState(value && value.startMin !== null ? hhmm(value.startMin) : "");
  const [proba, setProba] = useState(false);
  const [bladSerwera, setBladSerwera] = useState("");
  const { pending, zapisz: wyslij } = useSave();
  const otwarty = useRef(false);
  useEffect(() => {
    otwarty.current = true;
    return () => {
      otwarty.current = false;
    };
  }, []);

  const name = nazwa.trim();
  const startMin = parseHour(godzina);
  const zlaNazwa = name === "";
  // Miniony termin może zostać przy swojej dacie
  const zlaData = data_ === null || (data_ < data.today && data_ !== value?.date);
  const zlaGodzina = godzina.trim() !== "" && startMin === null;

  async function zapisz() {
    setProba(true);
    if (zlaNazwa) return document.getElementById("tf-nazwa")?.focus();
    if (zlaData) return document.getElementById("tf-data")?.querySelector("button")?.focus();
    if (zlaGodzina) return document.getElementById("tf-godzina")?.focus();
    setBladSerwera("");
    const w = await wyslij(() => onSave({ name, date: data_, startMin }));
    if (!w || w.ok) return;
    if (otwarty.current) setBladSerwera(w.message);
    else toast.error(w.message);
  }

  return (
    <form
      id={ID_FORMULARZA}
      noValidate
      className="flex flex-none flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void zapisz();
      }}
    >
      <div className={FLD}>
        <label htmlFor="tf-nazwa" className={ETYKIETA}>
          Nazwa
        </label>
        <Input
          id="tf-nazwa"
          autoFocus={onCancel !== undefined}
          autoComplete="off"
          maxLength={80}
          placeholder="np. Test modułu 8"
          value={nazwa}
          aria-invalid={proba && zlaNazwa}
          aria-describedby={proba && zlaNazwa ? "tf-nazwa-blad" : undefined}
          onChange={(e) => setNazwa(e.target.value)}
          className={cn(POLE, "font-sans")}
        />
        {proba && zlaNazwa && (
          <span id="tf-nazwa-blad" role="alert" className={FERR}>
            Wpisz nazwę terminu.
          </span>
        )}
      </div>
      <div className="grid grid-cols-[1fr_110px] gap-3">
        <div id="tf-data" className={FLD}>
          <span className={ETYKIETA}>Data</span>
          <DateField
            value={data_}
            onChange={setData}
            today={data.today}
            weekStart={data.weekStart}
            min={data.today}
            shortcuts={[]}
            invalid={proba && zlaData}
            describedBy={proba && zlaData ? "tf-data-blad" : undefined}
          />
        </div>
        <div className={FLD}>
          <label htmlFor="tf-godzina" className={ETYKIETA}>
            Godzina
          </label>
          <Input
            id="tf-godzina"
            autoComplete="off"
            maxLength={5}
            placeholder="opcjonalnie"
            value={godzina}
            aria-invalid={proba && zlaGodzina}
            aria-describedby={proba && zlaGodzina ? "tf-godzina-blad" : undefined}
            onChange={(e) => setGodzina(e.target.value)}
            className={cn(POLE, "font-sans")}
          />
        </div>
      </div>
      {proba && zlaData && (
        <span id="tf-data-blad" role="alert" className={FERR}>
          Wybierz datę, nie wcześniej niż dziś.
        </span>
      )}
      {proba && zlaGodzina && (
        <span id="tf-godzina-blad" role="alert" className={FERR}>
          Wpisz godzinę jako gg:mm albo zostaw puste.
        </span>
      )}
      <p className="m-0 text-xs leading-4 text-[#52525b]">W Kalendarzu widać go na górze dnia. Nie zajmuje czasu w planie.</p>
      {bladSerwera && (
        <p role="alert" className={FERR}>
          {bladSerwera}
        </p>
      )}
      {onCancel && (
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="outline" className="border-black/10 bg-white text-[13.5px]" onClick={onCancel}>
            Anuluj
          </Button>
          <Button type="submit" size="sm" className="text-[13.5px]" disabled={pending}>
            {value ? "Zapisz termin" : "Dodaj termin"}
          </Button>
        </div>
      )}
    </form>
  );
}

// „+” w karcie 05: ten sam formularz z wyborem kursu
export function TermDialog({
  data,
  courseId,
  onSave,
  onClose,
}: {
  data: LearnData;
  // Kurs zaznaczony na start; bez niego pierwszy nieukończony
  courseId?: string;
  onSave: TermActions["save"];
  onClose: () => void;
}) {
  const kursy = data.courses.filter((c) => c.status !== "fin");
  const [wybrany, setWybrany] = useState(courseId ?? kursy[0]?.id);
  const [pending, setPending] = useState(false);
  return (
    <SportDialog
      narrow
      title="Dodaj termin"
      description="Test, egzamin albo oddanie projektu w kursie."
      pending={pending}
      onClose={onClose}
      actions={
        <Button type="submit" form={ID_FORMULARZA} className="px-4" disabled={pending}>
          Dodaj termin
        </Button>
      }
    >
      <div className={cn(FLD, "flex-none")}>
        <span className={ETYKIETA}>Kurs</span>
        <ToggleGroup type="single" aria-label="Kurs" value={wybrany} onValueChange={(v) => v && setWybrany(v)} spacing={1.5} className="w-full flex-wrap">
          {kursy.map((c) => (
            <ToggleGroupItem key={c.id} value={c.id} className={cn(CHIP_OKNA, "group/k max-w-full gap-1.5")}>
              <i
                aria-hidden="true"
                className="size-2 flex-none rounded-[2px] group-data-[state=on]/k:shadow-[0_0_0_1.5px_#fff]"
                style={{ background: PLATFORM_ICON[c.platform].color }}
              />
              <span className="truncate">{c.title}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <TermForm
        value={null}
        data={data}
        onSave={async (t) => {
          setPending(true);
          const w = await onSave(wybrany, null, t);
          if (w.ok) onClose();
          else setPending(false);
          return w;
        }}
      />
    </SportDialog>
  );
}
