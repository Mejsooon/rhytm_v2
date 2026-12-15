"use client";

// Zakończenie, wstrzymanie i usunięcie projektu (CMProjects .opts, askV): co z otwartymi zadaniami i blokami z Kalendarza.
// Otwierać tylko, gdy leaveQuestion(project, mode) nie jest null.
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { OPT, RD } from "@/features/calendar/scope-dialog";
import { ETYKIETA } from "@/features/learn/genres-dialog";
import { plPlural } from "@/features/sport/model";
import { FLD, SportDialog } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import type { Project } from "./model";
import { leaveQuestion, type LeaveChoice } from "./project-change";

// Sama odmiana, bez liczby
const odmiana = (n: number, one: string, few: string, many: string) => plPlural(n, one, few, many).slice(String(n).length + 1);

const TEKSTY = {
  done: { tytul: (n: string) => `Zakończyć „${n}”?`, opis: "Wszystkie zadania są zrobione.", przycisk: "Zakończ projekt", powrot: "" },
  hold: { tytul: (n: string) => `Wstrzymać „${n}”?`, opis: "Zadania zostają, a kondycja przestaje się liczyć.", przycisk: "Wstrzymaj projekt", powrot: " Stały blok wróci po wznowieniu." },
  plan: { tytul: (n: string) => `Przenieść „${n}” do planowanych?`, opis: "Zadania zostają, a kondycja przestaje się liczyć.", przycisk: "Przenieś projekt", powrot: " Stały blok wróci po „Zacznij teraz”." },
  delete: { tytul: (n: string) => `Usunąć „${n}”?`, opis: "Projekt zniknie razem z zadaniami i kamieniami.", przycisk: "Usuń projekt", powrot: "" },
};

function Wybor({ label, value, onChange, options }: { label: string; value: boolean; onChange: (v: boolean) => void; options: { v: boolean; t: string; d: string }[] }) {
  return (
    <div className={cn(FLD, "flex-none")}>
      <span className={ETYKIETA}>{label}</span>
      <RadioGroup aria-label={label} value={String(value)} onValueChange={(v) => onChange(v === "true")} className="flex flex-col gap-2">
        {options.map((o) => (
          <label key={o.t} className={cn(OPT, "has-data-[state=checked]:bg-[#f6faf7]")}>
            <RadioGroupItem value={String(o.v)} className={RD} />
            <span>
              <b className="block font-medium">{o.t}</b>
              <span className="mt-px block text-xs leading-4 text-muted-foreground">{o.d}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}

export function LeaveDialog({
  project: p,
  mode,
  onConfirm,
  onCancel,
}: {
  project: Project;
  mode: "done" | "hold" | "plan" | "delete";
  onConfirm: (choice: LeaveChoice) => void;
  onCancel: () => void;
}) {
  const [wybor, setWybor] = useState<LeaveChoice>({ closeOpen: false, removeCalendar: false });
  // Nowe dane mogły w międzyczasie zabrać powód pytania
  const q = leaveQuestion(p, mode) ?? { open: 0, calendar: 0, own: 0, series: false };
  const razem = p.tasks.length;
  const t = TEKSTY[mode];
  const jeden = q.calendar === 1;

  const znika = q.own
    ? `${odmiana(q.own, "Zniknie", "Znikną", "Zniknie")} ${plPlural(q.own, "przyszły blok", "przyszłe bloki", "przyszłych bloków")} z projektu${q.series ? " i stały blok co tydzień" : ""}.`
    : q.series
      ? "Zniknie stały blok co tydzień."
      : "Projekt nie ma własnych przyszłych bloków.";

  return (
    <SportDialog
      title={t.tytul(p.title)}
      description={mode === "done" && q.open > 0 ? `Zostało ${plPlural(q.open, "otwarte zadanie", "otwarte zadania", "otwartych zadań")} z ${razem}.` : t.opis}
      className="w-[min(460px,calc(100vw-32px))]"
      pending={false}
      onClose={onCancel}
      actions={
        <Button className={cn("px-4", mode === "delete" && "bg-[#b42318] text-white hover:bg-[#9b1c13]")} onClick={() => onConfirm(wybor)}>
          {t.przycisk}
        </Button>
      }
    >
      {q.open > 0 && (
        <Wybor
          label="Otwarte zadania"
          value={wybor.closeOpen}
          onChange={(closeOpen) => setWybor({ ...wybor, closeOpen })}
          options={[
            {
              v: false,
              t: "Zostaw jako niezrobione",
              d: `Postęp zostaje ${razem - q.open}/${razem}, ${q.open === 1 ? "zadanie będzie oznaczone" : "zadania będą oznaczone"} jako pominięte.`,
            },
            { v: true, t: "Oznacz wszystkie jako zrobione", d: `Postęp ${razem}/${razem}, z dzisiejszą datą.` },
          ]}
        />
      )}
      {q.calendar > 0 && (
        <Wybor
          label={`${plPlural(q.calendar, "blok dodany", "bloki dodane", "bloków dodanych")} w Kalendarzu`}
          value={wybor.removeCalendar}
          onChange={(removeCalendar) => setWybor({ ...wybor, removeCalendar })}
          options={[
            {
              v: false,
              t: "Zostaw",
              d:
                mode === "delete"
                  ? `${jeden ? "Zostanie" : "Zostaną"} w Kalendarzu jako „Bez projektu”.`
                  : `Nadal ${jeden ? "przypięty" : "przypięte"}, po zrobieniu ${jeden ? "liczy" : "liczą"} się do czasu projektu.`,
            },
            { v: true, t: "Usuń", d: "W Kalendarzu zostaną tylko minione." },
          ]}
        />
      )}
      <p className="m-0 text-xs leading-4 text-[#52525b]">{`${znika} Minione i trwające zostają.${q.series ? t.powrot : ""}`}</p>
    </SportDialog>
  );
}
