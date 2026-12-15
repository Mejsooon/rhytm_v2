"use client";

// Ekran „Nauka / kursy” (CMLearnCourses): nagłówek, odczyt, „Kontynuuj naukę”, tabela kursów i prawa kolumna.
// Postęp i status kursu zmieniają się od razu, a zapisy każdego kursu idą po kolei, każdy z wersją z poprzedniego.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { plPlural } from "@/features/sport/model";
import { BLAD_ZAPISU, useUndoToast } from "@/features/sport/sport-dialog";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { changeCourse, completeNext, dropLessonTime, setLearnGoal, undoCourse, type CourseResult } from "./course-actions";
import { CourseDialog } from "./course-dialog";
import { CourseFeature } from "./course-feature";
import { courseChange, firstPlanDay, lessonName, planLabel, type CourseChange } from "./course-model";
import { CourseSheet } from "./course-sheet";
import { CoursesSide } from "./courses-side";
import { CoursesTable } from "./courses-table";
import { coursesReadout, COURSE_STATUS, featuredCourse, hmLong, type Course, type LearnData } from "./model";
import { LearnReadouts, LearnSwitch } from "./readouts";
import { TermDialog, useTermActions } from "./term-form";

const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";

export type CoursesDialog = { kind: "add" } | { kind: "edit"; course: Course } | { kind: "term" };

// „next” to lekcja więcej niż w bazie, a nie numer z ekranu
type Krok = CourseChange | { kind: "next" };

// Kurs po zmianie, tak jak policzy ją serwer; null = usunięty
function poZmianie(c: Course, krok: Krok, d: LearnData): Course | null {
  const { course, blocks } = courseChange(c, krok.kind === "next" ? { kind: "progress", to: c.done + 1 } : krok, d.today);
  const { deleted, ...zmienione } = course;
  if (deleted) return null;
  const nowy = { ...c, ...zmienione };
  if (blocks) nowy.nextBlock = blocks !== "end" && nowy.plan ? { date: firstPlanDay(nowy.plan, d.today, d.nowMin), startMin: nowy.plan.startMin } : null;
  return nowy;
}

function opisZmiany(c: Course, krok: Krok, d: LearnData, w: CourseResult): string {
  const nowy = poZmianie(c, krok, d);
  if (!nowy) return `Usunięto kurs „${c.title}”${c.status === "active" && c.nextBlock ? " i przyszłe bloki" : ""}`;
  const ile = nowy.done - c.done;
  // O czasie mówi tylko skok o kilka lekcji
  const dzis = w.grew === undefined || ile <= 1 ? "" : ` · +${hmLong(w.grew)} dziś`;
  if (nowy.status === "fin" && c.status !== "fin")
    return `Ukończono kurs „${c.title}” — certyfikat dodany${c.nextBlock ? ", przyszłe bloki usunięte" : ""}${dzis}`;
  if (krok.kind === "status") return `„${c.title}” → ${COURSE_STATUS[nowy.status]}`;
  if (ile > 1) return `Ukończono ${plPlural(ile, "lekcję", "lekcje", "lekcji")}${dzis}`;
  return ile === 1 ? `Ukończono: ${lessonName(c, c.done)}` : `Cofnięto postęp w „${c.title}”`;
}

// Zapisy kursów z „Cofnij”, wspólne dla ekranu, okna i panelu. `courses` to kursy z nałożonymi zmianami.
export function useCourseActions(data: LearnData) {
  const router = useRouter();
  const undoToast = useUndoToast();
  // `chce` = zmiany w trakcie zapisu, `zapisane` = kursy potwierdzone, zanim przyjdą nowe dane (null = usunięty)
  const [stan, setStan] = useState<{ zrodlo: LearnData; chce: { nr: number; id: string; krok: Krok }[]; zapisane: Record<string, Course | null> }>({
    zrodlo: data,
    chce: [],
    zapisane: {},
  });
  let biezacy = stan;
  if (stan.zrodlo !== data) {
    biezacy = { zrodlo: data, chce: stan.chce, zapisane: {} };
    setStan(biezacy);
  }
  const courses = data.courses.flatMap((c) => {
    const kurs = biezacy.chce.reduce<Course | null>(
      (k, x) => (k && x.id === c.id ? poZmianie(k, x.krok, data) : k),
      c.id in biezacy.zapisane ? biezacy.zapisane[c.id] : c,
    );
    return kurs ? [kurs] : [];
  });

  const numer = useRef(0);
  // Ostatni zapis kursu: jego treść i obietnica wersji kursu po nim
  const kolejka = useRef(new Map<string, { klucz: string; wersja: Promise<string | undefined> }>());

  function wKolejce<T extends ActionResult & { updatedAt?: string }>(id: string, klucz: string, akcja: (wersja: string | undefined) => Promise<T>): Promise<T | null> {
    const widziana = courses.find((c) => c.id === id)?.updatedAt;
    const zapis = (kolejka.current.get(id)?.wersja ?? Promise.resolve(widziana)).then(async (wersja) => {
      const w = await akcja(wersja).catch(() => null);
      // Po nieudanym następne z kolejki liczyły się na stanie, którego nie ma: pusta wersja, aż do jej końca, każe serwerowi odmówić
      return { w, wersja: w?.ok && wersja !== "" ? (w.updatedAt ?? wersja) : "" };
    });
    const wpis = { klucz, wersja: zapis.then((z) => z.wersja) };
    kolejka.current.set(id, wpis);
    return zapis.then(({ w }) => {
      if (kolejka.current.get(id) === wpis) kolejka.current.delete(id);
      return w;
    });
  }

  // null = powtórzone kliknięcie, bez zapisu. `widziana`: wersja, na której zmiana powstała, gdy jest starsza niż ekran
  async function zapisz(c: Course, krok: Krok, tekst?: string, widziana?: string): Promise<CourseResult | null> {
    const klucz = JSON.stringify(krok);
    // Drugie kliknięcie w to samo (np. w zamykające się menu); lekcje liczą się za każdym razem
    if (krok.kind !== "next" && krok.kind !== "removeLesson" && kolejka.current.get(c.id)?.klucz === klucz) return null;
    const nr = ++numer.current;
    setStan((s) => ({ ...s, chce: [...s.chce, { nr, id: c.id, krok }] }));
    const w = await wKolejce(c.id, klucz, (wersja) => (krok.kind === "next" ? completeNext(c.id) : changeCourse(c.id, krok, widziana ?? wersja)));
    setStan((s) => {
      const chce = s.chce.filter((x) => x.nr !== nr);
      const baza = c.id in s.zapisane ? s.zapisane[c.id] : s.zrodlo.courses.find((x) => x.id === c.id);
      // Ta sama wersja: nowe dane przyszły przed odpowiedzią i już mają tę zmianę
      if (!w?.ok || !w.undo || !baza || baza.updatedAt === w.updatedAt) return { ...s, chce };
      const nowy = poZmianie(baza, krok, s.zrodlo);
      return { ...s, chce, zapisane: { ...s.zapisane, [c.id]: nowy && { ...nowy, updatedAt: w.updatedAt ?? nowy.updatedAt } } };
    });
    if (!w?.ok) {
      toast.error(w?.message ?? BLAD_ZAPISU);
      // Serwer odmówił, więc ekran może pokazywać nieaktualny kurs
      if (w) router.refresh();
      return w ?? { ok: false, message: BLAD_ZAPISU };
    }
    const { undo, logIds } = w;
    if (!undo) {
      // Nic do zmiany: w bazie jest już inaczej niż na ekranie
      router.refresh();
      return w;
    }

    const cofnij = async (): Promise<ActionResult> => {
      // Zmiany zlecone w trakcie cofania liczyły się na liście sprzed niego: pusta wersja każe serwerowi je odrzucić
      const u = await wKolejce(c.id, "", async () => ({ ...(await undoCourse(undo)), updatedAt: "" }));
      if (u?.ok) setStan((s) => ({ ...s, zapisane: Object.fromEntries(Object.entries(s.zapisane).filter(([id]) => id !== c.id)) }));
      return u ?? { ok: false, message: BLAD_ZAPISU };
    };
    const kilka = krok.kind === "progress" && krok.to - c.done > 1;
    const powiedz = () =>
      undoToast(
        tekst ?? opisZmiany(c, krok, data, w),
        cofnij,
        kilka && logIds
          ? {
              label: "Nie licz czasu",
              onClick: async () => {
                const u = await wKolejce(c.id, "", () => dropLessonTime(logIds));
                if (u?.ok) return undoToast("Czas tych lekcji nie jest liczony", cofnij);
                toast.error(u?.message ?? BLAD_ZAPISU);
                powiedz();
              },
            }
          : undefined,
      );
    powiedz();
    return w;
  }

  return {
    courses,
    // Każde kliknięcie to jedna lekcja
    next: (c: Course) => zapisz(c, { kind: "next" }),
    // `tekst` dla zmian, których opisZmiany nie zna: lista lekcji, dane kursu, termin bloków
    change: (c: Course, ch: CourseChange, tekst?: string, widziana?: string) => zapisz(c, ch, tekst, widziana),
  };
}

// Cel tygodnia zmienia się od razu; zapisy idą po kolei, a z czekających wysyła się tylko najnowszy
function useGoal(data: LearnData) {
  const [cel, setCel] = useState<{ zrodlo: LearnData; godziny: number | null; trwa: boolean }>({ zrodlo: data, godziny: null, trwa: false });
  if (cel.zrodlo !== data) setCel({ ...cel, zrodlo: data, godziny: cel.trwa ? cel.godziny : null });
  const czeka = useRef<number | null>(null);
  const trwa = useRef(false);

  async function zmien(n: number) {
    setCel((s) => ({ ...s, godziny: n, trwa: true }));
    czeka.current = n;
    if (trwa.current) return;
    trwa.current = true;
    let potwierdzony: number | null = null;
    let w: ActionResult | null = null;
    while (czeka.current !== null) {
      const wysylany: number = czeka.current;
      czeka.current = null;
      w = await setLearnGoal(wysylany).catch(() => null);
      if (w?.ok) potwierdzony = wysylany;
    }
    trwa.current = false;
    setCel((s) => ({ ...s, godziny: potwierdzony, trwa: false }));
    if (!w?.ok) toast.error(w?.message ?? BLAD_ZAPISU);
  }
  return [cel.godziny ?? data.goalHours, zmien] as const;
}

// Kurs w panelu. `?kurs=<id>` otwiera go, także na otwartym już ekranie; zamknięcie i nieznany kurs czyszczą adres,
// a „Wstecz” do adresu bez kursu zamyka panel, który ten adres otworzył.
export function useCoursePanel(openCourse: string | null, courses: Course[]) {
  const { replace } = useRouter();
  const [stan, setStan] = useState({ adres: openCourse, panel: openCourse });
  if (stan.adres !== openCourse) setStan({ adres: openCourse, panel: openCourse ?? (stan.panel === stan.adres ? null : stan.panel) });
  const nieznany = openCourse !== null && courses.every((c) => c.id !== openCourse);
  useEffect(() => {
    if (nieznany) replace("/nauka/kursy", { scroll: false });
  }, [nieznany, replace]);
  return {
    panel: courses.find((c) => c.id === stan.panel),
    openPanel: (id: string) => setStan((s) => ({ ...s, panel: id })),
    closePanel: () => {
      setStan((s) => ({ ...s, panel: null }));
      if (openCourse !== null) replace("/nauka/kursy", { scroll: false });
    },
  };
}

export function CoursesView({ data: zSerwera, openCourse }: { data: LearnData; openCourse: string | null }) {
  const { courses: zapisane, next, change } = useCourseActions(zSerwera);
  const terminy = useTermActions(zSerwera);
  const courses = terminy.apply(zapisane);
  const [goalHours, zmienCel] = useGoal(zSerwera);
  const data: LearnData = { ...zSerwera, courses, goalHours };

  const { panel, openPanel, closePanel } = useCoursePanel(openCourse, courses);
  const [okno, setOkno] = useState<CoursesDialog | null>(null);
  const dodaj = () => setOkno({ kind: "add" });
  const otworz = (c: Course) => openPanel(c.id);

  // Ostatnio wybrany w „Kontynuuj naukę”
  const [wybrany, setWybrany] = useState<string | null>(null);
  const [zakladka, setZakladka] = useState<Course["status"]>("active");
  // Nowy kurs do podświetlenia w tabeli
  const [dodany, setDodany] = useState<string | null>(null);
  const kurs = featuredCourse(courses, wybrany);

  async function zacznij(c: Course) {
    setWybrany(c.id);
    setZakladka("active");
    const w = await change(c, { kind: "status", to: "active" }, `Zaczynasz „${c.title}”${c.plan ? ` · bloki: ${planLabel(c.plan, data.clock)}` : ""}`);
    if (!w || w.ok) return;
    // Nie zaczął się: wraca poprzedni wybór, chyba że użytkownik zmienił go w międzyczasie
    setWybrany((id) => (id === c.id ? wybrany : id));
    setZakladka((z) => (z === "active" ? zakladka : z));
  }

  const wTrakcie = courses.filter((c) => c.status === "active").length;
  const certyfikaty = courses.filter((c) => c.status === "fin").length;

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        title="Kursy"
        webParent="Nauka"
        webParentHref="/nauka"
        webAction={
          <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={dodaj}>
            <Plus aria-hidden="true" className="size-[15px]" />
            Dodaj kurs
          </Button>
        }
      />

      <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4", WEJSCIE)}>
          <div>
            <span className="kk">:: 01 · Nauka · kursy</span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              Nauka<span className="text-[#8a8a86]"> / kursy</span>
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
              {`${plPlural(wTrakcie, "kurs", "kursy", "kursów")} w trakcie · ${plPlural(certyfikaty, "certyfikat", "certyfikaty", "certyfikatów")} · lekcje i bloki z Kalendarza liczą się do wspólnego celu nauki`}
            </p>
          </div>
          <LearnSwitch active="kursy" />
        </div>

        <div className={cn("[animation-delay:40ms]", WEJSCIE)}>
          <LearnReadouts items={coursesReadout(data, kurs?.id)} label="Odczyt nauki" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <div className={cn("[animation-delay:80ms]", WEJSCIE)}>
              <CourseFeature data={data} course={kurs} onPick={setWybrany} onNext={(c) => void next(c)} onOpen={otworz} onAdd={dodaj} />
            </div>
            <div className={cn("[animation-delay:120ms]", WEJSCIE)}>
              <CoursesTable
                data={data}
                tab={zakladka}
                addedId={dodany}
                onHighlighted={() => setDodany(null)}
                onTab={setZakladka}
                onNext={(c) => void next(c)}
                onStart={(c) => void zacznij(c)}
                onChange={(c, ch) => void change(c, ch)}
                onOpen={otworz}
                onEdit={(course) => setOkno({ kind: "edit", course })}
                onAdd={dodaj}
              />
            </div>
          </div>
          <CoursesSide data={data} onGoal={(n) => void zmienCel(n)} onOpen={otworz} onAddTerm={() => setOkno({ kind: "term" })} />
        </div>
      </div>
      {panel && (
        <CourseSheet
          key={panel.id}
          data={data}
          course={panel}
          terms={terminy}
          onNext={(c) => void next(c)}
          onChange={change}
          onEdit={(course) => setOkno({ kind: "edit", course })}
          onClose={closePanel}
        />
      )}
      {(okno?.kind === "add" || okno?.kind === "edit") && (
        <CourseDialog
          data={data}
          course={okno.kind === "edit" ? okno.course : null}
          onClose={() => setOkno(null)}
          onChange={change}
          onAdded={(id, status) => {
            setDodany(id);
            setZakladka(status);
            if (status === "active") setWybrany(id);
          }}
        />
      )}
      {okno?.kind === "term" && <TermDialog data={data} courseId={kurs?.id} onSave={terminy.save} onClose={() => setOkno(null)} />}
    </div>
  );
}
