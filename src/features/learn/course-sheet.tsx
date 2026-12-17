"use client";

// Panel kursu (CMLearnCourses .sheet, S): status, bloki nauki, terminy i lista lekcji z edycją w miejscu.
// Otwarty jest najwyżej jeden formularz; Escape zamyka najpierw jego, potem panel.
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { formatDatePl } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { plPlural } from "@/features/sport/model";
import { POLE, SEG, useReturnFocus, useSave } from "@/features/sport/sport-dialog";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { BlocksForm, blocksPlan, blocksValue, ID_DNI, ID_GODZINY, type BlocksValue } from "./blocks-form";
import { loadStudyBusy, type CourseResult } from "./course-actions";
import { cleanLessons, courseChange, lessonName, planLabel, suggestPlan, type BusySlot, type CourseChange } from "./course-model";
import { LINK } from "./courses-side";
import { ETYKIETA } from "./genres-dialog";
import { ID_LISTY, LessonListField, LIMIT_LEKCJI } from "./lesson-list-field";
import { blockLabel, COURSE_STATUS, courseInitials, PLATFORM_ICON, type Course, type LearnData, type Term } from "./model";
import { TermForm, type TermActions } from "./term-form";

// `nazwa` i `ile` z chwili otwarcia pola: po nich widać, że lista przesunęła się pod nim
type EdycjaNazwy = { kind: "lekcja"; index: number; nazwa: string; ile: number };
type Edycja = EdycjaNazwy | { kind: "lista" } | { kind: "bloki" } | { kind: "termin"; term: Term | null };
// Zmiana kursu z tekstem toastu; wynik po zapisie
type Zmien = (ch: CourseChange, tekst: string, widziana?: string) => Promise<CourseResult | null>;

const KARTA = "flex flex-none flex-col gap-2 rounded-[8px] border border-black/[.07] p-3.5";
const MALY = "border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6]";
const USUN = "text-[13.5px] text-[#b42318] hover:text-[#b42318]";
const WIERSZ = "group/w flex min-h-[34px] items-center gap-2.5 rounded-md px-1 hover:bg-[#fafaf8]";
const NAZWA =
  "h-7 min-w-0 flex-1 cursor-text truncate rounded-[4px] border-0 bg-transparent px-1.5 text-left text-sm outline-none hover:bg-[#f0f0ee] focus-visible:shadow-focus-inset group-data-[gotowe=true]/w:text-muted-foreground group-data-[gotowe=true]/w:line-through";
const IKONA =
  "grid size-7 flex-none cursor-pointer place-items-center rounded-[4px] border-0 bg-transparent p-0 text-muted-foreground outline-none hover:bg-[#f0f0ee] hover:text-[#18181b] focus-visible:opacity-100 focus-visible:shadow-focus-inset";
// Kosz widać po najechaniu na wiersz albo z klawiatury
const KOSZ = cn(IKONA, "opacity-0 group-focus-within/w:opacity-100 group-hover/w:opacity-100 hover:text-[#b42318]");
const PLAKIETKA = "inline-flex h-6 flex-none items-center rounded-md px-[9px] text-xs font-medium whitespace-nowrap";

const idNazwy = (i: number) => `lekcja-${i}`;

export function CourseSheet({
  data,
  course,
  terms,
  onNext,
  onChange,
  onEdit,
  onClose,
}: {
  data: LearnData;
  course: Course;
  terms: TermActions;
  onNext: (c: Course) => void;
  // Zapis przez useCourseActions: kolejka kursu, toast z „Cofnij” i komunikat o błędzie
  onChange: (c: Course, ch: CourseChange, tekst?: string, widziana?: string) => Promise<CourseResult | null>;
  onEdit: (c: Course) => void;
  onClose: () => void;
}) {
  const fokus = useReturnFocus();
  const [edycja, setEdycja] = useState<Edycja | null>(null);
  const n = course.lessons.length;
  // Tylko ten formularz: po zapisie może być już otwarty następny
  const zamknij = () => setEdycja((e) => (e === edycja ? null : e));

  const zmien: Zmien = (ch, tekst, widziana) => {
    const { status } = courseChange(course, ch, data.today).course;
    const skutek = status === "fin" ? " · kurs ukończony" : status === "active" ? " · kurs wraca do „W trakcie”" : "";
    return onChange(course, ch, tekst + skutek, widziana);
  };

  const pct = Math.round((course.done / n) * 100);
  const doOdhaczenia = course.terms.filter((t) => !t.done).length;
  const saNazwy = course.lessons.some(Boolean);
  const bloki =
    course.status === "fin"
      ? "brak, kurs ukończony"
      : course.plan
        ? `${planLabel(course.plan, data.clock)} · ${course.plan.durationMin} min${course.status === "plan" ? " · od startu kursu" : ""}`
        : // Z serii może zostać jeden blok przeniesiony w Kalendarzu
          course.nextBlock
          ? `tylko ${blockLabel(course.nextBlock, data)}`
          : "brak";

  return (
    <Sheet
      open
      onOpenChange={(o) => {
        if (o) return;
        // Klik w tło zamyka panel, zanim pole nazwy straci fokus i się zapisze
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        onClose();
      }}
    >
      <SheetContent
        {...fokus}
        onOpenAutoFocus={(e) => {
          fokus.onOpenAutoFocus(e);
          // Fokus na panelu, a nie na przełączniku statusu, który strzałką zmieniłby status kursu
          e.preventDefault();
          (e.target as HTMLElement).focus();
        }}
        onEscapeKeyDown={(e) => {
          if (!edycja) return;
          e.preventDefault();
          setEdycja(null);
          if (edycja.kind === "lekcja") wrocDoNazwy(edycja.index);
        }}
        className="border-black/[.07] bg-white text-sm leading-5 text-[#18181b]"
      >
        <div className="flex flex-none items-center gap-3 border-b border-black/[.07] px-6 pt-5 pb-4">
          <span
            aria-hidden="true"
            className="mt-1 grid size-[52px] flex-none place-items-center rounded-[8px] text-lg font-bold tracking-[-.02em] text-white"
            style={{ background: PLATFORM_ICON[course.platform].color }}
          >
            {courseInitials(course)}
          </span>
          <div className="min-w-0">
            <SheetTitle className="m-0 pr-5 font-[family-name:var(--font-dm-sans)] tracking-[-.01em] break-words">{course.title}</SheetTitle>
            <SheetDescription className="m-0 leading-5">{`${course.platform} · ${plPlural(n, "lekcja", "lekcje", "lekcji")}`}</SheetDescription>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto px-6 py-[18px]">
          <div className="flex flex-none flex-col gap-1.5">
            <span className={ETYKIETA}>Status</span>
            <ToggleGroup
              type="single"
              variant="outline"
              aria-label="Status"
              value={course.status}
              onValueChange={(v) => v && void onChange(course, { kind: "status", to: v as Course["status"] })}
              className="w-full"
            >
              {(Object.keys(COURSE_STATUS) as Course["status"][]).map((s) => (
                <ToggleGroupItem key={s} value={s} className={cn(SEG, "h-[34px] flex-auto px-2")}>
                  {COURSE_STATUS[s]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div className="flex flex-none items-center justify-between gap-3">
            <dl className="m-0 grid min-w-0 flex-1 grid-cols-2 gap-3 text-[13px] leading-[18px] [&_dd]:m-0 [&_dt]:mb-1">
              <div>
                <dt className={ETYKIETA}>Platforma</dt>
                <dd>{course.platform}</dd>
              </div>
              <div>
                <dt className={ETYKIETA}>Ukończ do</dt>
                <dd className="font-mono tabular-nums">
                  {course.due ? formatDatePl(course.due) : course.finishedOn ? `ukończony ${formatDatePl(course.finishedOn)}` : "bez terminu"}
                </dd>
              </div>
            </dl>
            <Button size="sm" variant="outline" className={MALY} onClick={() => onEdit(course)}>
              Edytuj
            </Button>
          </div>

          {edycja?.kind === "bloki" && course.status !== "fin" ? (
            <BlocksEdit data={data} course={course} zmien={zmien} onClose={zamknij} />
          ) : (
            <div className="flex flex-none items-center justify-between gap-3">
              <div className="min-w-0">
                <span className={ETYKIETA}>Bloki nauki</span>
                <span className="mt-1 block text-[13px] leading-[18px]">{bloki}</span>
              </div>
              {course.status !== "fin" && (
                <Button size="sm" variant="outline" className={MALY} onClick={() => setEdycja({ kind: "bloki" })}>
                  {course.plan ? "Zmień" : "Zaplanuj"}
                </Button>
              )}
            </div>
          )}

          <section aria-labelledby="sh-terminy" className={KARTA}>
            <Naglowek id="sh-terminy" tytul="Terminy">
              {course.terms.length === 0 ? "brak" : doOdhaczenia > 0 ? `${doOdhaczenia} do odhaczenia` : "wszystkie odhaczone"}
            </Naglowek>
            {course.terms.length > 0 && (
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                {course.terms.map((t) => (
                  <li key={t.id} data-gotowe={t.done} className={WIERSZ}>
                    <Ptaszek checked={t.done} label={`${t.done ? "Cofnij odhaczenie" : "Odhacz termin"}: ${t.name}`} onToggle={() => terms.setDone(t, !t.done)} />
                    <span className="w-10 flex-none font-mono text-xs leading-4 text-[#52525b] tabular-nums">{formatDatePl(t.date).slice(0, 5)}</span>
                    <button
                      type="button"
                      aria-label={`Edytuj termin: ${t.name}`}
                      title={t.name}
                      className={NAZWA}
                      // Ponowny klik w edytowany termin zostawia ten sam formularz
                      onClick={() => (edycja?.kind === "termin" && edycja.term?.id === t.id) || setEdycja({ kind: "termin", term: t })}
                    >
                      {`${t.name}${t.startMin === null ? "" : ` · ${formatClockTime(Math.floor(t.startMin / 60), t.startMin % 60, data.clock)}`}`}
                    </button>
                    {!t.done && t.date < data.today && <span className={cn(PLAKIETKA, "bg-[#fdecec] text-[#b42318]")}>po terminie</span>}
                    <button
                      type="button"
                      aria-label={`Usuń termin: ${t.name}`}
                      className={KOSZ}
                      onClick={() => {
                        if (edycja?.kind === "termin" && edycja.term?.id === t.id) setEdycja(null);
                        terms.remove(t);
                      }}
                    >
                      <Trash2 aria-hidden="true" className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {edycja?.kind === "termin" ? (
              <TermForm
                key={edycja.term?.id ?? "nowy"}
                value={edycja.term}
                data={data}
                onSave={async (t) => {
                  const w = await terms.save(course.id, edycja.term, t);
                  if (w.ok) zamknij();
                  return w;
                }}
                onCancel={zamknij}
              />
            ) : (
              course.status !== "fin" && (
                <Button size="sm" variant="ghost" className="self-start text-[13.5px] has-[>svg]:px-3" onClick={() => setEdycja({ kind: "termin", term: null })}>
                  <Plus aria-hidden="true" className="size-[13px]" />
                  Dodaj termin
                </Button>
              )
            )}
          </section>

          <section aria-labelledby="sh-lekcje" className={KARTA}>
            <Naglowek id="sh-lekcje" tytul="Lekcje">
              {`${course.done} z ${n} · ${pct}%`}
            </Naglowek>
            <Progress
              value={pct}
              aria-label="Postęp kursu"
              className="bg-black/[.06] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-[#3f7350] *:data-[slot=progress-indicator]:duration-500 *:data-[slot=progress-indicator]:ease-[cubic-bezier(.16,1,.3,1)]"
            />
            {edycja?.kind === "lista" ? (
              <ListEdit course={course} zmien={zmien} onClose={zamknij} />
            ) : (
              <>
                <button type="button" className={cn(LINK, "mt-0.5 self-start text-sm font-normal")} onClick={() => setEdycja({ kind: "lista" })}>
                  {saNazwy ? "Edytuj całą listę" : "Wklej listę lekcji"}
                </button>
                <p className="m-0 mt-0.5 text-xs leading-4 text-[#52525b]">
                  Zaznacz lekcję, żeby oznaczyć ją i wszystkie wcześniejsze jako ukończone. Kliknij nazwę, żeby ją zmienić.
                </p>
                <Lekcje
                  course={course}
                  edytowana={edycja?.kind === "lekcja" ? edycja : null}
                  onEdit={setEdycja}
                  onProgress={(to) => void onChange(course, { kind: "progress", to })}
                  zmien={zmien}
                />
              </>
            )}
          </section>
        </div>

        <div className="flex flex-none justify-between border-t border-black/[.07] px-6 py-3.5">
          <Button
            size="sm"
            variant="ghost"
            className={USUN}
            onClick={() => {
              onClose();
              void onChange(course, { kind: "delete" });
            }}
          >
            Usuń kurs
          </Button>
          <Button size="sm" className="text-[13.5px] has-[>svg]:px-3" disabled={course.status === "fin"} onClick={() => onNext(course)}>
            <Check aria-hidden="true" className="size-3" strokeWidth={2.5} />
            Ukończ następną
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Naglowek({ id, tytul, children }: { id: string; tytul: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between">
      <b id={id} className="text-[13px] leading-[18px] font-semibold">
        {tytul}
      </b>
      <span className="font-mono text-xs leading-4 text-[#52525b] tabular-nums">{children}</span>
    </div>
  );
}

// Ptaszek podskakuje po zaznaczeniu, ale nie przy otwarciu panelu
function Ptaszek({ checked, label, onToggle }: { checked: boolean; label: string; onToggle: () => void }) {
  const [stan, setStan] = useState({ checked, zmieniony: false });
  if (stan.checked !== checked) setStan({ checked, zmieniony: true });
  return (
    <Checkbox
      checked={checked}
      onCheckedChange={onToggle}
      aria-label={label}
      className={cn(
        "size-5 cursor-pointer bg-white hover:border-[#3f7350] data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] [&_svg]:size-[11px] [&_svg]:stroke-3",
        stan.zmieniony && "[&_svg]:animate-[rh-pop_.35s_cubic-bezier(.34,1.56,.64,1)]",
      )}
    />
  );
}

// Po Enter, Esc i przyciskach pola fokus wraca na nazwę lekcji
const wrocDoNazwy = (i: number) => setTimeout(() => document.getElementById(idNazwy(i))?.focus(), 0);

const LISTA_ZMIENIONA = "Lista lekcji się zmieniła. Spróbuj ponownie.";

type Akcja = "zaznacz" | "edytuj" | "usun" | "pisz" | "zapisz" | "anuluj";

function Lekcje({
  course,
  edytowana,
  onEdit,
  onProgress,
  zmien,
}: {
  course: Course;
  edytowana: EdycjaNazwy | null;
  onEdit: (e: EdycjaNazwy | null) => void;
  onProgress: (to: number) => void;
  zmien: Zmien;
}) {
  const { lessons, done } = course;
  // Tekst z pola nazwy, które może zniknąć razem z lekcją
  const wpisana = useRef<string | null>(null);

  function wykonaj(akcja: Akcja, i: number, nazwa = "") {
    if (akcja === "zaznacz") return onProgress(i < done ? i : i + 1);
    if (akcja === "pisz") return void (wpisana.current = nazwa);
    if (akcja === "edytuj") return onEdit({ kind: "lekcja", index: i, nazwa: lessons[i], ile: lessons.length });
    if (akcja === "usun") return void zmien({ kind: "removeLesson", index: i }, `Usunięto lekcję „${lessonName(course, i)}”`);
    onEdit(null);
    const nowa = nazwa.trim();
    if (akcja === "anuluj" || !edytowana || nowa === edytowana.nazwa) return;
    if (lessons[i] !== edytowana.nazwa || lessons.length !== edytowana.ile) return void toast.error(LISTA_ZMIENIONA);
    void zmien(
      { kind: "lessons", lessons: lessons.map((x, j) => (j === i ? nowa : x)) },
      nowa ? `Zmieniono nazwę lekcji ${i + 1}` : `Lekcja ${i + 1} jest bez nazwy`,
    );
  }
  // Wiersze dostają jedną stałą funkcję, więc przy 500 lekcjach rysują się tylko te zmienione
  const aktualne = useRef(wykonaj);
  useLayoutEffect(() => {
    aktualne.current = wykonaj;
  });
  // Lekcja zniknęła spod otwartego pola (odświeżenie albo nieudane dodanie)
  const zniknela = edytowana !== null && edytowana.index >= lessons.length;
  useEffect(() => {
    if (!zniknela) return;
    if (wpisana.current !== null && wpisana.current.trim() !== edytowana?.nazwa) toast.error(LISTA_ZMIENIONA);
    onEdit(null);
  }, [zniknela, edytowana, onEdit]);
  // Nowe pole zaczyna bez wpisanego tekstu
  useEffect(() => {
    wpisana.current = null;
  }, [edytowana]);
  const onAction = useCallback((akcja: Akcja, i: number, nazwa?: string) => aktualne.current(akcja, i, nazwa), []);

  return (
    <>
      <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
        {lessons.map((nazwa, i) => (
          <Lekcja
            key={i}
            index={i}
            nazwa={nazwa}
            gotowa={i < done}
            nastepna={i === done}
            jedyna={lessons.length === 1}
            edytowana={i === edytowana?.index}
            onAction={onAction}
          />
        ))}
      </ul>
      <Button
        size="sm"
        variant="ghost"
        className="self-start text-[13.5px] has-[>svg]:px-3"
        onClick={() => {
          if (lessons.length >= LIMIT_LEKCJI) return void toast(`Kurs może mieć najwyżej ${LIMIT_LEKCJI} lekcji.`);
          void zmien({ kind: "lessons", lessons: [...lessons, ""] }, `Dodano lekcję ${lessons.length + 1}`);
          onEdit({ kind: "lekcja", index: lessons.length, nazwa: "", ile: lessons.length + 1 });
        }}
      >
        <Plus aria-hidden="true" className="size-[13px]" />
        Dodaj lekcję
      </Button>
    </>
  );
}

const Lekcja = memo(function Lekcja({
  index: i,
  nazwa,
  gotowa,
  nastepna,
  jedyna,
  edytowana,
  onAction,
}: {
  index: number;
  nazwa: string;
  gotowa: boolean;
  nastepna: boolean;
  jedyna: boolean;
  edytowana: boolean;
  onAction: (akcja: Akcja, i: number, nazwa?: string) => void;
}) {
  const etykieta = `Zmień nazwę lekcji ${i + 1}`;
  const pokazana = nazwa || `Lekcja ${i + 1}`;
  return (
    <li data-gotowe={gotowa} className={cn(WIERSZ, "[contain-intrinsic-size:auto_34px] [content-visibility:auto]")}>
      <Ptaszek checked={gotowa} label={pokazana} onToggle={() => onAction("zaznacz", i)} />
      <span className="min-w-5 flex-none text-right font-mono text-xs leading-4 text-[#52525b] tabular-nums">{i + 1}</span>
      {edytowana ? (
        <PoleNazwy etykieta={etykieta} podpowiedz={`Lekcja ${i + 1}`} nazwa={nazwa} onEnd={(akcja, wpisana) => onAction(akcja, i, wpisana)} onType={(tekst) => onAction("pisz", i, tekst)} index={i} />
      ) : (
        <>
          <button
            type="button"
            id={idNazwy(i)}
            aria-label={nazwa ? `${etykieta}: ${nazwa}` : etykieta}
            title={pokazana}
            className={cn(NAZWA, !nazwa && "text-muted-foreground")}
            onClick={() => onAction("edytuj", i)}
          >
            {pokazana}
          </button>
          {nastepna && <span className={cn(PLAKIETKA, "bg-[#eef2fd] text-[#2643a8]")}>następna</span>}
          {!jedyna && (
            <button
              type="button"
              aria-label={`Usuń lekcję ${i + 1}`}
              className={KOSZ}
              // Po pierwszym kliknięciu stoi tu już następna lekcja, więc drugie z podwójnego nic nie robi
              onClick={(e) => e.detail <= 1 && onAction("usun", i)}
            >
              <Trash2 aria-hidden="true" className="size-3.5" />
            </button>
          )}
        </>
      )}
    </li>
  );
});

// Zapisuje Enter, ✓ i wyjście z pola; Escape obsługuje panel
function PoleNazwy({
  etykieta,
  podpowiedz,
  nazwa,
  index,
  onEnd,
  onType,
}: {
  etykieta: string;
  podpowiedz: string;
  nazwa: string;
  index: number;
  onEnd: (akcja: "zapisz" | "anuluj", wpisana: string) => void;
  onType: (tekst: string) => void;
}) {
  const [wpisana, setWpisana] = useState(nazwa);
  const koniec = (akcja: "zapisz" | "anuluj") => {
    onEnd(akcja, wpisana);
    wrocDoNazwy(index);
  };
  return (
    <>
      <Input
        autoFocus
        aria-label={etykieta}
        autoComplete="off"
        placeholder={podpowiedz}
        maxLength={200}
        value={wpisana}
        onChange={(e) => {
          setWpisana(e.target.value);
          onType(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) koniec("zapisz");
        }}
        onBlur={(e) => {
          // Przejście do innego okna (pole dalej aktywne) i na ✓ albo ✕ obok nie kończy edycji
          if (document.activeElement === e.target || e.relatedTarget?.parentElement === e.target.parentElement) return;
          onEnd("zapisz", wpisana);
        }}
        className={cn(POLE, "h-7 min-w-0 flex-1 px-1.5 font-sans")}
      />
      <button type="button" aria-label="Zapisz nazwę" className={IKONA} onClick={() => koniec("zapisz")}>
        <Check aria-hidden="true" className="size-3.5" />
      </button>
      <button type="button" aria-label="Anuluj zmianę" className={IKONA} onClick={() => koniec("anuluj")}>
        <X aria-hidden="true" className="size-3.5" />
      </button>
    </>
  );
}

function ListEdit({ course, zmien, onClose }: { course: Course; zmien: Zmien; onClose: () => void }) {
  // Puste linie wypadają z listy, więc lekcje bez nazwy mają numer
  const [tekst, setTekst] = useState(() => (course.lessons.some(Boolean) ? course.lessons.map((_, i) => lessonName(course, i)).join("\n") : ""));
  // Z tych lekcji powstaje tekst, więc nie może nadpisać nowszych; zmiana postępu albo statusu nie przeszkadza
  const [otwarte] = useState({ lekcje: course.lessons, wersja: course.updatedAt });
  const [proba, setProba] = useState(false);
  const { pending, zapisz: wyslij } = useSave();
  const lekcje = cleanLessons(tekst);
  const n = lekcje.length;
  const ostrzezenie =
    n === 0 || n > LIMIT_LEKCJI
      ? ""
      : n < course.done
        ? `Masz ukończone ${plPlural(course.done, "lekcję", "lekcje", "lekcji")}, a lista ma ${n}. Po zapisie kurs będzie ukończony.`
        : n === course.done && course.status !== "fin"
          ? "Lista ma tyle lekcji, ile masz ukończonych. Po zapisie kurs będzie ukończony."
          : "";

  useEffect(() => document.getElementById(ID_LISTY)?.focus(), []);

  async function zapisz() {
    setProba(true);
    if (n === 0 || n > LIMIT_LEKCJI) return document.getElementById(ID_LISTY)?.focus();
    const inne = JSON.stringify(course.lessons) !== JSON.stringify(otwarte.lekcje);
    const w = await wyslij(
      async () => (await zmien({ kind: "lessons", lessons: lekcje }, `Zapisano listę: ${plPlural(n, "lekcja", "lekcje", "lekcji")}`, inne ? otwarte.wersja : undefined)) ?? { ok: false as const },
    );
    if (w?.ok) onClose();
  }

  return (
    <div className="mt-1 flex flex-col gap-2">
      <LessonListField value={tekst} onChange={setTekst} tried={proba} />
      {ostrzezenie && (
        <p role="status" className="m-0 text-xs leading-[18px] text-[#7a5a06]">
          {ostrzezenie}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" className={MALY} onClick={onClose}>
          Anuluj
        </Button>
        <Button size="sm" className="text-[13.5px]" disabled={pending} onClick={() => void zapisz()}>
          Zapisz listę
        </Button>
      </div>
    </div>
  );
}

function BlocksEdit({ data, course, zmien, onClose }: { data: LearnData; course: Course; zmien: Zmien; onClose: () => void }) {
  // Bez terminu: wt i cz 19:00 z makiety do czasu odpowiedzi Kalendarza
  const [bloki, setBloki] = useState<BlocksValue>(() => (course.plan ? blocksValue(course.plan) : { days: [2, 4], time: "19:00", durationMin: 45 }));
  const [zajete, setZajete] = useState<BusySlot[] | null>(null);
  // Spóźniona podpowiedź nie zmienia terminu, który już jest albo który użytkownik wybrał
  const wybrany = useRef(course.plan !== null);
  const [proba, setProba] = useState(false);
  const { pending, zapisz: wyslij } = useSave();

  useEffect(() => document.getElementById(ID_DNI)?.querySelector("button")?.focus(), []);

  const { today } = data;
  useEffect(() => {
    let aktualny = true;
    loadStudyBusy(course.id).then(
      (w) => {
        if (!aktualny || !w.ok) return;
        setZajete(w.busy);
        if (!wybrany.current) setBloki(blocksValue(suggestPlan(w.busy, today)));
      },
      () => {},
    );
    return () => {
      aktualny = false;
    };
  }, [course.id, today]);

  async function zapisz(usun: boolean) {
    const plan = usun ? null : blocksPlan(bloki);
    if (!usun && !plan) {
      setProba(true);
      return (bloki.days.length === 0 ? document.getElementById(ID_DNI)?.querySelector("button") : document.getElementById(ID_GODZINY))?.focus();
    }
    const tekst = plan
      ? `Bloki nauki: ${planLabel(plan, data.clock)}${course.status === "plan" ? ", od startu kursu" : ""}`
      : `Usunięto przyszłe bloki kursu „${course.title}”`;
    const w = await wyslij(async () => (await zmien({ kind: "plan", plan }, tekst)) ?? { ok: false as const });
    if (w?.ok) onClose();
  }

  return (
    <div className={cn(KARTA, "gap-3")}>
      <b className="text-[13px] leading-[18px] font-semibold">Bloki nauki</b>
      {/* Ramkę ma już ta karta */}
      <div
        role="presentation"
        className="*:border-0 *:p-0"
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target instanceof HTMLInputElement) void zapisz(false);
        }}
      >
        <BlocksForm
          value={bloki}
          onChange={(v) => {
            wybrany.current = true;
            setBloki(v);
          }}
          busy={zajete}
          tried={proba}
          today={today}
          nowMin={data.nowMin}
          clock={data.clock}
          weekStart={data.weekStart}
          starts={course.status === "active" ? "now" : "later"}
        />
      </div>
      <div className="flex items-center gap-2">
        {(course.plan || course.nextBlock) && (
          <Button size="sm" variant="ghost" className={USUN} disabled={pending} onClick={() => void zapisz(true)}>
            Usuń bloki
          </Button>
        )}
        <Button size="sm" variant="outline" className={cn(MALY, "ml-auto")} onClick={onClose}>
          Anuluj
        </Button>
        <Button size="sm" className="text-[13.5px]" disabled={pending} onClick={() => void zapisz(false)}>
          Zapisz termin
        </Button>
      </div>
    </div>
  );
}
