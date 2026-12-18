"use client";

// Open it only when leaveQuestion(project, mode) is not null
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { OPT, RD } from "@/features/calendar/scope-dialog";
import { LABEL } from "@/features/learn/genres-dialog";
import { plPlural } from "@/features/sport/model";
import { FLD, SportDialog } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import type { Project } from "./model";
import { leaveQuestion, type LeaveChoice } from "./project-change";

const pluralForm = (n: number, one: string, few: string, many: string) => plPlural(n, one, few, many).slice(String(n).length + 1);

const TEXTS = {
  done: { title: (n: string) => `Zakończyć „${n}”?`, description: "Wszystkie zadania są zrobione.", button: "Zakończ projekt", back: "" },
  hold: { title: (n: string) => `Wstrzymać „${n}”?`, description: "Zadania zostają, a kondycja przestaje się liczyć.", button: "Wstrzymaj projekt", back: " Stały blok wróci po wznowieniu." },
  plan: { title: (n: string) => `Przenieść „${n}” do planowanych?`, description: "Zadania zostają, a kondycja przestaje się liczyć.", button: "Przenieś projekt", back: " Stały blok wróci po „Zacznij teraz”." },
  delete: { title: (n: string) => `Usunąć „${n}”?`, description: "Projekt zniknie razem z zadaniami i kamieniami.", button: "Usuń projekt", back: "" },
};

function Choice({ label, value, onChange, options }: { label: string; value: boolean; onChange: (v: boolean) => void; options: { v: boolean; t: string; d: string }[] }) {
  return (
    <div className={cn(FLD, "flex-none")}>
      <span className={LABEL}>{label}</span>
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
  const [choice, setChoice] = useState<LeaveChoice>({ closeOpen: false, removeCalendar: false });
  // New data may have removed the reason for the question in the meantime
  const q = leaveQuestion(p, mode) ?? { open: 0, calendar: 0, own: 0, series: false };
  const total = p.tasks.length;
  const t = TEXTS[mode];
  const single = q.calendar === 1;

  const removal = q.own
    ? `${pluralForm(q.own, "Zniknie", "Znikną", "Zniknie")} ${plPlural(q.own, "przyszły blok", "przyszłe bloki", "przyszłych bloków")} z projektu${q.series ? " i stały blok co tydzień" : ""}.`
    : q.series
      ? "Zniknie stały blok co tydzień."
      : "Projekt nie ma własnych przyszłych bloków.";

  return (
    <SportDialog
      title={t.title(p.title)}
      description={mode === "done" && q.open > 0 ? `Zostało ${plPlural(q.open, "otwarte zadanie", "otwarte zadania", "otwartych zadań")} z ${total}.` : t.description}
      className="w-[min(460px,calc(100vw-32px))]"
      pending={false}
      onClose={onCancel}
      actions={
        <Button className={cn("px-4", mode === "delete" && "bg-[#b42318] text-white hover:bg-[#9b1c13]")} onClick={() => onConfirm(choice)}>
          {t.button}
        </Button>
      }
    >
      {q.open > 0 && (
        <Choice
          label="Otwarte zadania"
          value={choice.closeOpen}
          onChange={(closeOpen) => setChoice({ ...choice, closeOpen })}
          options={[
            {
              v: false,
              t: "Zostaw jako niezrobione",
              d: `Postęp zostaje ${total - q.open}/${total}, ${q.open === 1 ? "zadanie będzie oznaczone" : "zadania będą oznaczone"} jako pominięte.`,
            },
            { v: true, t: "Oznacz wszystkie jako zrobione", d: `Postęp ${total}/${total}, z dzisiejszą datą.` },
          ]}
        />
      )}
      {q.calendar > 0 && (
        <Choice
          label={`${plPlural(q.calendar, "blok dodany", "bloki dodane", "bloków dodanych")} w Kalendarzu`}
          value={choice.removeCalendar}
          onChange={(removeCalendar) => setChoice({ ...choice, removeCalendar })}
          options={[
            {
              v: false,
              t: "Zostaw",
              d:
                mode === "delete"
                  ? `${single ? "Zostanie" : "Zostaną"} w Kalendarzu jako „Bez projektu”.`
                  : `Nadal ${single ? "przypięty" : "przypięte"}, po zrobieniu ${single ? "liczy" : "liczą"} się do czasu projektu.`,
            },
            { v: true, t: "Usuń", d: "W Kalendarzu zostaną tylko minione." },
          ]}
        />
      )}
      <p className="m-0 text-xs leading-4 text-[#52525b]">{`${removal} Minione i trwające zostają.${q.series ? t.back : ""}`}</p>
    </SportDialog>
  );
}
