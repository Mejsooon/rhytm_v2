"use client";

// Strona projektu (CMProject): nagłówek z kondycją, odczyt, kamienie, zadania i prawa kolumna.
// Filtr kamienia jest tu, bo zmieniają go kafelki kamieni i przełącznik nad zadaniami.
import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { ArrowLeft, Pencil } from "lucide-react";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { LearnReadouts } from "@/features/learn/readouts";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { EditProjectDialog } from "./edit-project-dialog";
import { Milestones } from "./milestones";
import { condition, dm, milestoneShort, PROJECT_STATUS, projectReadout, type Condition, type ProjectsData } from "./model";
import { NAGLOWEK, PANEL } from "./portfolio-side";
import { useProjectSave } from "./portfolio-view";
import { KOLOR_KONDYCJI, ProjectSide, zapasTekst } from "./project-side";

const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TLO_KONDYCJI: Record<Condition["key"], string> = { ok: "#edf4ef", all: "#edf4ef", done: "#edf4ef", risk: "#fff7ed", late: "#fdecec", new: "#eef2fd", none: "#f4f4f5" };
const AKCJA = "h-8 border-black/10 bg-white hover:bg-[#f6f6f6] has-[>svg]:px-4";

// Przejęte repo może być dowolnym tekstem, więc linkiem jest tylko http(s) i coś w kształcie domeny
const adresRepo = (r: string) => (/^https?:\/\/[^\s/]/i.test(r) ? r : /^([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(r) ? `https://${r}` : null);

// Projekt z loadProjects(…, id) jest w danych jedyny
export function ProjectView({ data: zSerwera }: { data: ProjectsData }) {
  const { projects, pending, question, change } = useProjectSave(zSerwera);
  const data: ProjectsData = { ...zSerwera, projects };
  const p = projects[0];
  const [edycja, setEdycja] = useState(false);
  const [wybrany, setWybrany] = useState<string | null>(null);
  // Usunięty kamień znika też z filtra
  const kamien = p.milestones.find((m) => m.id === wybrany) ?? null;
  const zadania = p.tasks.filter((t) => !kamien || t.milestoneId === kamien.id);

  const c = condition(p, data.today);
  const odczyt = projectReadout(p, data);
  const kondycja = odczyt.find((r) => r.k === "Kondycja")!;
  const odznaka =
    c.key === "none"
      ? PROJECT_STATUS[p.status]
      : c.key === "done"
        ? c.label
        : `${c.label} · ${c.key === "all" ? "wszystko zrobione" : c.key === "new" ? `ocena od ${dm(c.evalOn!)}` : zapasTekst(c.slack)}`;
  const adres = adresRepo(p.repo);
  // Okno trzyma wersję projektu z otwarcia, więc w trakcie zapisu byłoby od razu nieaktualne
  const edytuj = pending ? undefined : () => setEdycja(true);

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader title={p.title} webParent="Projekty" webParentHref="/projekty" />

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex items-end justify-between gap-4 max-[1100px]:flex-wrap", WEJSCIE)}>
          <div className="min-w-0">
            <span className="kk block truncate">
              {`:: 01 · Projekty · ${data.areas.find((a) => a.id === p.areaId)?.name ?? "—"}`}
              {p.repo && " · "}
              {adres ? (
                <a href={adres} target="_blank" rel="noopener noreferrer" className="rounded-sm text-inherit no-underline underline-offset-3 outline-none hover:text-[#18181b] hover:underline focus-visible:shadow-focus">
                  {p.repo}
                </a>
              ) : (
                <span>{p.repo}</span>
              )}
            </span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em] break-words">
              {p.title}
              <span className="text-[#b4b4b0]"> / projekt</span>
            </h2>
            {p.description && <p className="m-0 mt-1.5 max-w-[90ch] text-sm leading-5 break-words whitespace-pre-line text-[#52525b]">{p.description}</p>}
          </div>
          <div className="flex flex-none items-center gap-2">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span
                    tabIndex={0}
                    className="inline-flex h-8 cursor-default items-center gap-[7px] rounded-md px-3 text-[13px] font-medium whitespace-nowrap outline-none focus-visible:shadow-[0_0_0_2px_#1f3a2b]"
                    style={{ color: KOLOR_KONDYCJI[c.key], background: TLO_KONDYCJI[c.key] }}
                  >
                    <i aria-hidden="true" className="size-2 flex-none rounded-[2px] bg-current" />
                    {odznaka}
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom" align="end" className="flex max-w-[300px] min-w-[220px] flex-col gap-0.5 text-xs leading-4">
                  <b className="mb-1 font-mono text-[10.5px] font-medium tracking-[.06em] text-[#a1a1aa] uppercase">Kondycja</b>
                  {kondycja.rows.map((x) => (
                    <span key={x.k} className="flex items-baseline justify-between gap-5 py-0.5">
                      <span className="whitespace-nowrap text-[#a1a1aa]">{x.k}</span>
                      <em className="text-right font-medium text-[#fafafa] not-italic tabular-nums">{x.v}</em>
                    </span>
                  ))}
                  <span className={cn(kondycja.rows.length > 0 && "mt-1.5 border-t border-white/[.14] pt-1.5 text-[#a1a1aa]")}>{kondycja.note}</span>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <Button asChild variant="outline" className={AKCJA}>
              <Link href="/projekty">
                <ArrowLeft aria-hidden="true" className="size-[15px]" />
                Portfel
              </Link>
            </Button>
            {c.key === "all" && (
              <Button className="h-8 shadow-none" onClick={() => change(p, { kind: "status", to: "done" })}>
                Zakończ projekt
              </Button>
            )}
            <Button variant="outline" aria-haspopup="dialog" disabled={!edytuj} className={AKCJA} onClick={edytuj}>
              <Pencil aria-hidden="true" className="size-[15px]" />
              Edytuj
            </Button>
          </div>
        </div>

        {/* Kondycja ma w odczycie swój kolor, nie tylko zielony albo czerwony */}
        <div
          className={cn("[animation-delay:40ms] [&_[aria-label=Kondycja]>b]:text-(--kondycja) [&_[aria-label=Kondycja]>b+span]:text-(--kondycja)", WEJSCIE)}
          style={{ "--kondycja": KOLOR_KONDYCJI[c.key] } as CSSProperties}
        >
          <LearnReadouts items={odczyt} label="Odczyt projektu" />
        </div>

        {/* Poniżej 1340 px oś i kafelki kamieni nie mieszczą się obok prawej kolumny */}
        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1340px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <Milestones data={data} project={p} selected={kamien?.id ?? null} onSelect={setWybrany} onEdit={edytuj} />

            <section aria-labelledby="tk-t" className={cn(PANEL, "[animation-delay:120ms]")}>
              <div className={NAGLOWEK}>
                <span id="tk-t" className="kk whitespace-nowrap">
                  {":: 03 · "}
                  <b>Zadania</b>
                  {` · ${zadania.length}`}
                </span>
                {p.milestones.length > 0 && (
                  <ToggleGroup type="single" aria-label="Filtr kamienia milowego" value={kamien?.id ?? "all"} onValueChange={(v) => v && setWybrany(v === "all" ? null : v)} className={cn(SEG, "min-w-0")}>
                    {[{ id: "all", name: "Wszystkie" }, ...p.milestones].map((m) => (
                      <ToggleGroupItem key={m.id} value={m.id} title={m.name} className={cn(SEG_ITEM, "h-7 min-w-0 shrink px-2.5 text-[13px]")}>
                        <span className="truncate">{milestoneShort(m)}</span>
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                )}
              </div>
              {/* Tablica i lista zadań: Task 11, filtr w `kamien` */}
              <p className="m-0 px-6 py-3 font-mono text-[11.5px] leading-5 text-[#8a8a86]">
                {`${kamien ? kamien.name : "wszystkie kamienie"} · ${zadania.filter((t) => t.status === "done").length}/${zadania.length} zrobione`}
              </p>
            </section>
          </div>
          <ProjectSide data={data} project={p} onEdit={edytuj} />
        </div>
      </div>

      {question}
      {edycja && <EditProjectDialog project={p} data={data} onClose={() => setEdycja(false)} onSaved={() => {}} />}
    </div>
  );
}
