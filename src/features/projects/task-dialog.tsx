"use client";

// Okno zadania (CMProjectTask): kamień, status, priorytet, termin, blok w Kalendarzu i notatka
import { useState } from "react";

import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { ETYKIETA } from "@/features/learn/genres-dialog";
import { hhmm, parseHour } from "@/features/sport/model";
import { DateField, FERR, FLD, POLE, SEG, SportDialog, SwitchRow, useSave } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { OPIS, OptionalDate } from "./add-project-dialog";
import { dm, type Priority, type Project, type ProjectsData, type Task, type TaskStatus } from "./model";
import { taskInputSchema } from "./schemas";
import type { TaskInput } from "./task-actions";
import { PRIORITY, STATUSY, TASK_STATUS } from "./tasks-board";

const BEZ_KAMIENIA = "bez";
const ZLE_GODZINY = "Podaj godziny gg:mm, koniec po początku.";

function Wybor<T extends string>({ nazwa, opcje, value, onChange }: { nazwa: string; opcje: { id: T; label: string; color?: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className={FLD}>
      <span className={ETYKIETA}>{nazwa}</span>
      <ToggleGroup type="single" variant="outline" spacing={0} aria-label={nazwa} value={value} onValueChange={(v) => v && onChange(v as T)} className="max-w-full flex-wrap">
        {opcje.map((o) => (
          <ToggleGroupItem key={o.id} value={o.id} className={cn(SEG, "h-[34px] max-w-full gap-[7px]")}>
            {o.color && <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: o.color }} />}
            <span className="truncate">{o.label}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

// Kamieni bywa dużo i mają dowolne nazwy: osobne przyciski zawijają się równo, a bardzo długa nazwa kończy się „…”
function WyborKamienia({ opcje, value, onChange }: { opcje: { id: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className={FLD}>
      <span className={ETYKIETA}>Kamień milowy</span>
      <ToggleGroup type="single" spacing={1.5} aria-label="Kamień milowy" value={value} onValueChange={(v) => v && onChange(v)} className="w-full flex-wrap">
        {opcje.map((o) => (
          <ToggleGroupItem
            key={o.id}
            value={o.id}
            title={o.label}
            className="h-[30px] max-w-full min-w-0 shrink rounded-[6px] border border-black/10 bg-white px-2.5 text-[13px] font-medium text-[#3f3f46] shadow-[0_1px_2px_rgba(0,0,0,.05)] hover:bg-black/[.04] hover:text-[#3f3f46] data-[state=on]:border-[#18181b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white"
          >
            <span className="truncate">{o.label}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

export function TaskDialog({
  project: p,
  task: t,
  data,
  milestoneId,
  onSave,
  onDelete,
  onClose,
}: {
  project: Project;
  // Zadanie z chwili otwarcia: pola pochodzą z niego, więc odświeżone dane ich nie zmieniają. null = nowe
  task: Task | null;
  data: ProjectsData;
  // Kamień nowego zadania
  milestoneId: string | null;
  // false = nie zapisano, powód idzie do `onError`
  onSave: (i: TaskInput, onError: (message: string) => void) => Promise<boolean>;
  onDelete: (t: Task) => void;
  onClose: () => void;
}) {
  // Bez minionych i odwróconych dat projektu, bo wtedy nie dałoby się wybrać żadnego dnia
  const max = p.due !== null && p.due >= data.today && p.due >= (p.start ?? "") ? p.due : undefined;
  const pojutrze = addDays(data.today, 2);

  const [nazwa, setNazwa] = useState(t?.title ?? "");
  const [kamien, setKamien] = useState(t ? t.milestoneId : milestoneId);
  const [status, setStatus] = useState<TaskStatus>(t?.status ?? "todo");
  const [priorytet, setPriorytet] = useState<Priority>(t?.priority ?? "mid");
  const [termin, setTermin] = useState(t?.due ?? null);
  const [notatka, setNotatka] = useState(t?.note ?? "");
  const [zBlokiem, setZBlokiem] = useState(Boolean(t?.block));
  const [dzien, setDzien] = useState<IsoDate>(t?.block?.date ?? (max && max < pojutrze ? max : pojutrze));
  const [od, setOd] = useState(hhmm(t?.block?.startMin ?? 1080));
  const [doGodziny, setDoGodziny] = useState(hhmm(t?.block?.endMin ?? 1200));
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, zapisz: wyslij } = useSave();

  const tytul = nazwa.trim();
  const startMin = parseHour(od);
  const blok = zBlokiem ? { date: dzien, startMin: startMin ?? -1, endMin: doGodziny.trim() === "24:00" ? 1440 : (parseHour(doGodziny) ?? -1) } : null;
  const poprawny = taskInputSchema.shape.block.safeParse(blok);
  const ruszony = blok !== null && !(t?.block && blok.date === t.block.date && blok.startMin === t.block.startMin && blok.endMin === t.block.endMin);
  // „Teraz” jest z chwili wczytania strony; dokładne sprawdza serwer
  const miniony = ruszony && startMin !== null && (blok.date < data.today || (blok.date === data.today && startMin <= data.nowMin));
  const powod = poprawny.error?.issues[0]?.message;
  const bladBloku = miniony
    ? `Blok w przeszłości: teraz jest ${dm(data.today)}, ${hhmm(data.nowMin)}.`
    : powod === ZLE_GODZINY && max
      ? `Podaj dzień do ${formatDatePl(max)} i godziny gg:mm, koniec po początku.`
      : powod;
  const zlyBlok = proba && bladBloku !== undefined;

  async function zapisz() {
    if (pending) return;
    setProba(true);
    if (!tytul) return document.getElementById("zd-nazwa")?.focus();
    if (bladBloku !== undefined) return document.getElementById("zd-od")?.focus();
    setBlad("");
    const w = await wyslij(async () => ({ ok: await onSave({ title: tytul, milestoneId: kamien, status, priority: priorytet, due: termin, note: notatka, block: blok }, setBlad) }));
    if (w?.ok) onClose();
  }

  const kamienie = [...p.milestones.map((m) => ({ id: m.id, label: m.name })), { id: BEZ_KAMIENIA, label: "Bez kamienia" }];

  return (
    <SportDialog
      title={t ? "Zadanie" : "Nowe zadanie"}
      description={`${p.title} · ${t ? (p.milestones.find((m) => m.id === t.milestoneId)?.name ?? "bez kamienia") : "trafi do kolumny wybranego statusu"}`}
      pending={pending}
      onClose={onClose}
      info={
        <>
          {blad && (
            <p role="alert" className={cn(FERR, "w-full")}>
              {blad}
            </p>
          )}
          {t && (
            <Button variant="ghost" disabled={pending} className="mr-auto px-4 font-normal text-[#b42318] hover:bg-[#fdecec] hover:text-[#b42318]" onClick={() => onDelete(t)}>
              Usuń zadanie
            </Button>
          )}
        </>
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          {t ? "Zapisz" : "Dodaj zadanie"}
        </Button>
      }
    >
      {/* Enter w każdym polu jednoliniowym zapisuje */}
      <div
        role="presentation"
        className="flex flex-none flex-col gap-2"
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target instanceof HTMLInputElement) void zapisz();
        }}
      >
        <div className={FLD}>
          <label htmlFor="zd-nazwa" className={ETYKIETA}>
            Nazwa
          </label>
          <Input
            id="zd-nazwa"
            aria-label="Nazwa zadania"
            autoComplete="off"
            maxLength={200}
            placeholder="np. Ustawienia i kosz"
            value={nazwa}
            aria-invalid={proba && !tytul}
            aria-describedby={proba && !tytul ? "zd-nazwa-blad" : undefined}
            onChange={(e) => setNazwa(e.target.value)}
            className={cn(POLE, "font-sans")}
          />
          {proba && !tytul && (
            <span id="zd-nazwa-blad" role="alert" className={FERR}>
              Wpisz nazwę zadania.
            </span>
          )}
        </div>

        {p.milestones.length > 0 && <WyborKamienia opcje={kamienie} value={kamien ?? BEZ_KAMIENIA} onChange={(v) => setKamien(v === BEZ_KAMIENIA ? null : v)} />}
        <Wybor nazwa="Status" opcje={STATUSY.map((id) => ({ id, ...TASK_STATUS[id] }))} value={status} onChange={setStatus} />
        <Wybor nazwa="Priorytet" opcje={(Object.keys(PRIORITY) as Priority[]).map((id) => ({ id, ...PRIORITY[id] }))} value={priorytet} onChange={setPriorytet} />
        <OptionalDate name="Termin" label="Termin zadania" hint="opcjonalnie" value={termin} onChange={setTermin} min={p.start ?? undefined} max={max} keep={t?.due} data={data} />

        <SwitchRow label="Zaplanuj blok w Kalendarzu" hint={`Liczy się do czasu projektu (plan ${p.planHours} h w tygodniu)`} checked={zBlokiem} onChange={setZBlokiem} />
        {zBlokiem && (
          <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-3">
              <div className={FLD}>
                <span className={ETYKIETA}>Dzień</span>
                <DateField
                  full
                  label="Dzień bloku"
                  value={dzien}
                  onChange={setDzien}
                  today={data.today}
                  weekStart={data.weekStart}
                  min={data.today}
                  max={max}
                  shortcuts={[]}
                  invalid={zlyBlok}
                  describedBy={zlyBlok ? "zd-blok-blad" : undefined}
                  className="w-full"
                />
              </div>
              {(
                [
                  ["zd-od", "Od", "Początek bloku", od, setOd],
                  ["zd-do", "Do", "Koniec bloku", doGodziny, setDoGodziny],
                ] as const
              ).map(([id, etykieta, label, value, onChange]) => (
                <div key={id} className={FLD}>
                  <label htmlFor={id} className={ETYKIETA}>
                    {etykieta}
                  </label>
                  <Input
                    id={id}
                    aria-label={label}
                    autoComplete="off"
                    maxLength={5}
                    placeholder="gg:mm"
                    value={value}
                    aria-invalid={zlyBlok}
                    aria-describedby={zlyBlok ? "zd-blok-blad" : undefined}
                    onChange={(e) => onChange(e.target.value)}
                    className={cn(POLE, "font-sans")}
                  />
                </div>
              ))}
            </div>
            {zlyBlok && (
              <span id="zd-blok-blad" role="alert" className={FERR}>
                {bladBloku}
              </span>
            )}
          </div>
        )}

        <div className={FLD}>
          <label htmlFor="zd-notatka" className={ETYKIETA}>
            Notatka
          </label>
          <Textarea id="zd-notatka" maxLength={5000} placeholder="Co trzeba zrobić, linki, ustalenia" value={notatka} onChange={(e) => setNotatka(e.target.value)} className={cn(OPIS, "min-h-[72px]")} />
        </div>
      </div>
    </SportDialog>
  );
}
