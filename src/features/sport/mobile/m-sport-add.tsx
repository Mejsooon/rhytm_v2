"use client";

// Arkusz „Dodaj trening” (MNSportAdd): bieg, siłownia — pusty trening (czipy szablonów i „Wszystkie”),
// inny sport oraz osobno „Zaplanuj trening”.
import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, ChevronRight } from "lucide-react";

import { FormDialog } from "@/components/controls";
import type { TemplateWithItems } from "../load-sport";

const WIERSZ =
  "flex min-h-[60px] w-full cursor-pointer items-center gap-3 border-0 border-b border-solid border-black/[.06] bg-transparent px-3.5 py-3 text-left text-foreground outline-none last:border-b-0 focus-visible:shadow-focus-inset";
const KAFEL = "grid size-9 flex-none place-items-center rounded-lg text-sm font-semibold";
const GRUPA = "overflow-hidden rounded-2xl border border-border bg-white";

function Wiersz({ litera, tlo, tekst, nazwa, opis, onClick }: { litera: ReactNode; tlo: string; tekst: string; nazwa: string; opis: string; onClick: () => void }) {
  return (
    <button type="button" className={WIERSZ} onClick={onClick}>
      <span aria-hidden="true" className={KAFEL} style={{ background: tlo, color: tekst }}>
        {litera}
      </span>
      <span className="min-w-0 flex-1">
        <b className="block font-medium">{nazwa}</b>
        <span className="text-[13px] text-muted-foreground">{opis}</span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="text-[#a1a1aa]" />
    </button>
  );
}

export function MSportAdd({
  templates,
  onRun,
  onGym,
  onActivity,
  onPlan,
  onClose,
}: {
  templates: TemplateWithItems[];
  onRun: () => void;
  // null = pusty trening
  onGym: (templateId: string | null) => void;
  onActivity: () => void;
  onPlan: () => void;
  onClose: () => void;
}) {
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title="Dodaj trening">
      <div className="flex flex-col gap-3 pb-3">
        <div className={GRUPA}>
          <Wiersz litera="B" tlo="#fef6e0" tekst="#92400e" nazwa="Bieg" opis="Dystans, czas, tempo" onClick={onRun} />
          <Wiersz litera="S" tlo="#f4f4f5" tekst="#3f3f46" nazwa="Siłownia — pusty trening" opis="Ćwiczenia i serie dodasz w trakcie" onClick={() => onGym(null)} />
          {templates.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b border-black/[.06] pt-1 pr-3.5 pb-3 pl-[62px]">
              {templates.slice(0, 3).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onGym(t.id)}
                  className="h-11 cursor-pointer rounded-full border border-border bg-white px-4 text-[15px] font-medium text-foreground outline-none focus-visible:shadow-focus"
                >
                  {t.name}
                </button>
              ))}
              <Link href="/sport/szablony" className="inline-flex min-h-11 items-center px-1 text-[15px] text-[#3f7350] no-underline outline-none focus-visible:shadow-focus">
                Wszystkie
              </Link>
            </div>
          )}
          <Wiersz litera="I" tlo="#fef3c7" tekst="#713f12" nazwa="Inny sport" opis="Tenis, rower, joga, pole dance…" onClick={onActivity} />
        </div>
        <div className={GRUPA}>
          <Wiersz litera={<CalendarDays size={18} />} tlo="#f1f6f2" tekst="#3f7350" nazwa="Zaplanuj trening" opis="Dzień i godzina, trafi do kalendarza" onClick={onPlan} />
        </div>
      </div>
    </FormDialog>
  );
}
