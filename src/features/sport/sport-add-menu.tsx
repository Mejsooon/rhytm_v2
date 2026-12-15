"use client";

// Menu „Dodaj trening” (CMSport .addm): zapis biegu, siłowni i innego sportu, szablony siłowni, „Zaplanuj trening”,
// oraz „+” w dniu kalendarza (CMSport .mc2-a i .mc2-m)
import { useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronDown, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { TemplateWithItems } from "./load-sport";
import type { IsoDate, SportItem } from "./model";
import { SportIcon } from "./sport-icon";
import { dataKrotko } from "./week-model";

// .mit, .mlbl i .msep z makiety
const POZYCJA = "gap-2.5 rounded-lg px-2 py-[7px] text-foreground focus:bg-[#f4f4f5]";
const ETYKIETA = "px-2 pt-1.5 pb-1 text-[11px] leading-4 font-medium text-muted-foreground";
const SZABLON = "h-[30px] cursor-pointer rounded-md border border-black/10 bg-white px-2.5 py-0 text-[13px] font-medium text-[#3f3f46] shadow-xs focus:bg-black/[.04]";
const KRESKA = "-mx-1.5 my-1 bg-[#f0f0f2]";

function Opis({ tytul, opis }: { tytul: string; opis: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <b className="text-[13px] leading-5 font-medium">{tytul}</b>
      <small className="text-xs leading-4 text-muted-foreground">{opis}</small>
    </span>
  );
}

export function SportAddMenu({
  templates,
  onRun,
  onEmptyGym,
  onTemplate,
  onActivity,
  onPlan,
}: {
  templates: TemplateWithItems[];
  onRun: () => void;
  onEmptyGym: () => void;
  onTemplate: (templateId: string) => void;
  onActivity: () => void;
  onPlan: () => void;
}) {
  return (
    // modal={false}: pozycje otwierają okna, a menu modalne blokowałoby kliknięcia pod nimi
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button className="gap-1.5 px-4 shadow-none has-[>svg]:px-4">
          <Plus aria-hidden="true" className="size-[15px]" />
          Dodaj trening
          <ChevronDown aria-hidden="true" className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="flex w-[320px] flex-col gap-0.5 rounded-lg border-black/[.07] p-1.5 shadow-lg">
        <DropdownMenuLabel className={ETYKIETA}>Zapisz trening</DropdownMenuLabel>
        <DropdownMenuItem className={POZYCJA} onSelect={onRun}>
          <SportIcon kind="run" />
          <Opis tytul="Bieg" opis="dystans, czas, tempo" />
        </DropdownMenuItem>
        <DropdownMenuItem className={POZYCJA} onSelect={onEmptyGym}>
          <SportIcon kind="gym" />
          <Opis tytul="Siłownia, pusty trening" opis="ćwiczenia i serie dodasz w trakcie" />
        </DropdownMenuItem>
        <DropdownMenuItem className={POZYCJA} onSelect={onActivity}>
          <SportIcon kind="other" color="#2f5fd0" />
          <Opis tytul="Inny sport" opis="tenis, rower, joga, pole dance…" />
        </DropdownMenuItem>
        <DropdownMenuSeparator className={KRESKA} />
        <DropdownMenuLabel className={ETYKIETA}>Z szablonu siłowni</DropdownMenuLabel>
        <div className="flex flex-wrap gap-1.5 px-2 pb-1.5">
          {templates.map((t) => (
            <DropdownMenuItem key={t.id} onSelect={() => onTemplate(t.id)} className={SZABLON}>
              {t.name}
            </DropdownMenuItem>
          ))}
          {templates.length === 0 && (
            <DropdownMenuItem asChild className={cn(SZABLON, "border-dashed")}>
              <Link href="/sport/szablony/nowy">+ Utwórz szablon</Link>
            </DropdownMenuItem>
          )}
        </div>
        <DropdownMenuSeparator className={KRESKA} />
        <DropdownMenuItem className={POZYCJA} onSelect={onPlan}>
          <span aria-hidden="true" className="grid size-[30px] flex-none place-items-center rounded-md bg-[#f4f4f5]">
            <CalendarDays className="size-[15px] text-[#3f3f46]" />
          </span>
          <Opis tytul="Zaplanuj trening" opis="dzień i godzina, trafi do Kalendarza" />
          <kbd className="rounded-[4px] border border-black/10 bg-white px-[5px] font-mono text-[11px] leading-4 text-[#52525b]">P</kbd>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// „+” w rogu dnia: widoczny po najechaniu na kratkę (group/dzien) albo z klawiatury; do dziś zapis, od jutra plan
export function DayAddMenu({
  date,
  day,
  future,
  column,
  row,
  onAdd,
}: {
  date: IsoDate;
  // „17 listopada”
  day: string;
  future: boolean;
  // Miejsce w siatce: menu w pierwszych czterech kolumnach równa do lewej krawędzi dnia, od czwartego tygodnia idzie w górę
  column: number;
  row: number;
  onAdd: (kind: SportItem["kind"], date: IsoDate) => void;
}) {
  const [doLewej, setDoLewej] = useState(0);
  const co = future ? "Zaplanuj trening" : "Zapisz trening";
  const lewa = column < 4;
  return (
    // modal={false}: jak w menu „Dodaj trening”
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`${co}: ${day}`}
          title={`${co} · ${dataKrotko(date)}`}
          // Odległość „+” od lewej krawędzi dnia (bez 6 px odstępu), zanim menu się otworzy
          onPointerDown={(e) => setDoLewej(e.currentTarget.offsetLeft - 6)}
          onKeyDown={(e) => setDoLewej(e.currentTarget.offsetLeft - 6)}
          className="absolute top-1.5 right-1.5 grid size-[22px] after:absolute after:-inset-[3px] cursor-pointer place-items-center rounded-md text-[#52525b] opacity-0 transition-[opacity,background-color] duration-150 group-hover/dzien:opacity-100 hover:bg-black/[.06] hover:text-[#18181b] focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#18181b] aria-expanded:bg-black/[.06] aria-expanded:text-[#18181b] aria-expanded:opacity-100"
        >
          <Plus aria-hidden="true" className="size-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={row < 3 ? "bottom" : "top"}
        sideOffset={row < 3 ? 4 : 2}
        align={lewa ? "start" : "end"}
        alignOffset={lewa ? -doLewej : 0}
        className="flex w-[208px] flex-col gap-0.5 rounded-lg border-black/[.07] p-1.5 shadow-lg data-[state=open]:[animation:rh-mnin_.18s_cubic-bezier(.16,1,.3,1)_both]!"
      >
        <DropdownMenuLabel className={ETYKIETA}>{`${co} · ${dataKrotko(date)}`}</DropdownMenuLabel>
        {(
          [
            ["gym", "Siłownia"],
            ["run", "Bieg"],
            ["other", "Inny sport"],
          ] as const
        ).map(([kind, nazwa]) => (
          <DropdownMenuItem key={kind} className={POZYCJA} onSelect={() => onAdd(kind, date)}>
            <SportIcon kind={kind} color="#2f5fd0" />
            <b className="text-[13px] leading-5 font-medium">{nazwa}</b>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
