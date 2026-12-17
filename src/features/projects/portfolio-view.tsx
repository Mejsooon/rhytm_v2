"use client";

// Ekran „Projekty / portfel” (CMProjects): filtr obszarów, odczyt, tabela albo tablica, oś czasu i prawa kolumna.
// Zmiany widać od razu, a zapisy jednego projektu (i jednego zadania na stronie projektu) idą po kolei, każdy z wersją z poprzedniego.
import { startTransition, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Pencil, Plus, Search } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { viewRange, weekdayOf } from "@/features/calendar/view-range";
import { weekLabel } from "@/features/learn/model";
import { LearnReadouts } from "@/features/learn/readouts";
import { plPlural } from "@/features/sport/model";
import { BLAD_ZAPISU, useUndoToast } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { bezOgonkow } from "@/features/pages/table-model";
import { AddProjectDialog } from "./add-project-dialog";
import { AreasDialog } from "./areas-dialog";
import { BEZ_MIEJSCA, seriesLabel } from "./blocks-model";
import { LeaveDialog } from "./leave-dialog";
import { condition, DNI, dm, filterAreas, portfolioReadout, type Project, type ProjectsData, type ProjectStatus } from "./model";
import { PortfolioSide, type Slot } from "./portfolio-side";
import { changeProject, planAttention, undoProject, type SaveResult } from "./project-actions";
import { leaveQuestion, projectChange, type LeaveChoice } from "./project-change";
import { COLUMNS, ProjectsBoard } from "./projects-board";
import { MENU, POZYCJA, ProjectsTable, type ProjectSort, type QuickChange } from "./projects-table";
import { Timeline } from "./timeline";

const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const ZAKLADKI: Record<ProjectStatus, { nazwa: string; pusto: string }> = {
  wip: { nazwa: "Aktywne", pusto: "Nie masz projektów w toku." },
  plan: { nazwa: "Planowane", pusto: "Nie masz planowanych projektów." },
  hold: { nazwa: "Wstrzymane", pusto: "Nic nie jest wstrzymane." },
  done: { nazwa: "Zrobione", pusto: "Jeszcze nic nie oddałeś." },
};
const STANY = Object.keys(ZAKLADKI) as ProjectStatus[];
const KOLEJNOSC = { late: 0, risk: 1, ok: 2, all: 2, new: 3, none: 4, done: 5 };
const ZOSTAW: LeaveChoice = { closeOpen: false, removeCalendar: false };

const bloki = (n: number) => plPlural(n, "blok", "bloki", "bloków");

// Projekt po zmianie, tak jak policzy ją serwer; null = usunięty
function poZmianie(p: Project, ch: QuickChange, d: ProjectsData): Project | null {
  if (ch.kind === "delete") return null;
  const nowy = projectChange(p, ch, d).change.project;
  // Nowe dane mają już tę zmianę
  if (!nowy) return p;
  return {
    ...p,
    status: ch.to,
    start: nowy.start_on ?? p.start,
    finishedOn: nowy.finished_on ?? null,
    resumedOn: nowy.resumed_on ?? p.resumedOn,
    ...(ch.to === "done" && ch.leave?.closeOpen && { tasks: p.tasks.map((t) => (t.status === "done" ? t : { ...t, status: "done" as const, doneOn: d.today })) }),
  };
}

// Komunikat po zmianie stanu albo usunięciu, także z okna edycji
export function opisZmiany(p: Project, ch: QuickChange, d: ProjectsData, w: Pick<SaveResult, "notice">, przeciagniety: boolean): string {
  const nazwa = `„${p.title}”`;
  const to = ch.kind === "delete" ? "delete" : ch.to;
  const otwarte = p.tasks.filter((t) => t.status !== "done").length;

  if (to === "wip") {
    const stale = p.status === "done" || !p.plan ? "" : w.notice ? BEZ_MIEJSCA : ` · bloki: ${seriesLabel(p.plan)}`;
    if (przeciagniety) return `${nazwa} → ${COLUMNS.wip.label}${stale}`;
    if (p.status === "done") return `${nazwa} wraca do W toku${otwarte ? ` · ${plPlural(otwarte, "zadanie znów otwarte", "zadania znów otwarte", "zadań znów otwartych")}` : ""}`;
    return `${p.status === "hold" ? "Wznowiono" : "Zaczynasz"} ${nazwa}${stale}`;
  }

  // Ile bloków zniknęło, a ile zostało
  let los = "";
  if (projectChange(p, ch, d).change.blocks?.some((b) => b.op === "end")) {
    const kalendarz = p.future.filter((b) => b.origin === "calendar" || b.foreign).length;
    const usuniete = p.future.filter((b) => b.origin === "project" && !b.foreign).length + (ch.leave?.removeCalendar ? kalendarz : 0);
    const zostaje = ch.leave?.removeCalendar ? 0 : kalendarz;
    const staly = p.series !== null && !p.series.ended;
    if (usuniete || staly) los += ` · usunięto ${[usuniete && bloki(usuniete), staly && "stały blok"].filter(Boolean).join(" i ")}`;
    if (zostaje) los += ` · ${plPlural(zostaje, "został", "zostały", "zostało").split(" ")[1]} ${bloki(zostaje)}${to === "delete" ? " bez projektu" : ""}`;
  }
  if (to === "delete") return `Usunięto ${nazwa}${los}`;
  if (to === "done") {
    const pominiete = ch.leave?.closeOpen ? 0 : otwarte;
    const wynik = p.tasks.length ? ` · ${p.tasks.length - pominiete}/${p.tasks.length}` : "";
    return `Zakończono ${nazwa}${wynik}${pominiete ? ` · pominięto ${pominiete}` : ""}${los}`;
  }
  return `${to === "hold" && p.status === "wip" ? `Wstrzymano ${nazwa}` : `${nazwa} → ${COLUMNS[to].label}`}${los}`;
}

// Zapisy projektów i ich zadań z „Cofnij”. `projects`: projekty z nałożonymi zmianami, które jeszcze się zapisują.
// `question`: pytanie o otwarte zadania i bloki z Kalendarza; ekran wstawia je u siebie.
export function useProjectSave(data: ProjectsData) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const [pending, startZapis] = useTransition();
  const [projects, pokaz] = useOptimistic(data.projects, (lista, z: { projectId: string; zmien: (p: Project) => Project | null }) =>
    lista.flatMap((p) => (p.id === z.projectId ? (z.zmien(p) ?? []) : p)),
  );
  // Zmiana, która czeka na odpowiedź w LeaveDialog
  const [pytanie, setPytanie] = useState<{ id: string; ch: QuickChange; cel: "done" | "hold" | "plan" | "delete"; przeciagniety: boolean } | null>(null);
  const pytany = pytanie && projects.find((p) => p.id === pytanie.id);
  // Ostatni zapis projektu albo zadania: klucz, dopóki trwa, i wersja po nim
  const zapisy = useRef(new Map<string, { klucz: string; wersja: Promise<string> }>());

  // `r`: projekt albo zadanie. `opis`: toast i jego dodatkowy przycisk. false = nie zapisano.
  function zapisz(
    r: { id: string; updatedAt: string },
    klucz: string,
    akcja: (wersja: string) => Promise<SaveResult>,
    opis: (w: SaveResult) => [tekst: string, inny?: { label: string; onClick: () => void }],
    zmiana?: Parameters<typeof pokaz>[0],
    naBlad: (message: string) => void = (message) => toast.error(message),
  ): Promise<boolean> {
    const poprzedni = zapisy.current.get(r.id);
    // Drugie kliknięcie w to samo, np. w zamykające się menu
    if (poprzedni?.klucz === klucz) return Promise.resolve(false);
    let koniec!: (z: { ok: boolean; wersja: string }) => void;
    const zapis = new Promise<{ ok: boolean; wersja: string }>((gotowe) => (koniec = gotowe));
    const wpis = { klucz, wersja: zapis.then((z) => z.wersja) };
    zapisy.current.set(r.id, wpis);

    // Akcja startuje w trakcie przejścia, więc nowe dane z serwera wchodzą razem ze zdjęciem zmiany optymistycznej.
    // Po `await` Next sam owija akcję w startTransition.
    // Zapis zadania nie zmienia wersji projektu, więc nie liczy się do `pending`.
    (data.projects.some((p) => p.id === r.id) ? startZapis : startTransition)(async () => {
      if (zmiana) pokaz(zmiana);
      const ostatnia = (await poprzedni?.wersja) ?? r.updatedAt;
      // Nowsza z dwóch: ekran może jeszcze nie mieć danych po poprzednim zapisie. Znaczniki są w UTC, więc porównują się jak tekst.
      const wersja = ostatnia > r.updatedAt ? ostatnia : r.updatedAt;
      const w = await akcja(wersja).catch(() => null);
      wpis.klucz = "";
      koniec({ ok: w?.ok === true, wersja: w?.ok ? (w.updatedAt ?? wersja) : wersja });
      if (!w?.ok) {
        // Zmiana samego stanu nie rusza cudzych zadań, więc pytanie o nie należy do okna edycji
        naBlad(w?.confirmLost ? `${w.message} Zmień to w „Edytuj”.` : (w?.message ?? BLAD_ZAPISU));
        // Serwer odmówił, więc ekran może pokazywać nieaktualny projekt
        if (w) router.refresh();
        return;
      }
      const { undo } = w;
      if (undo === undefined) return router.refresh();
      const [tekst, inny] = opis(w);
      undoToast(
        tekst,
        async () => {
          const u = await undoProject(undo);
          // „Cofnij” oddaje starszą wersję
          if (u.ok) zapisy.current.delete(r.id);
          return u;
        },
        inny,
      );
    });
    return zapis.then((z) => z.ok);
  }

  function zmien(p: Project, ch: QuickChange, przeciagniety: boolean) {
    void zapisz(p, JSON.stringify(ch), (wersja) => changeProject(p.id, ch, wersja), (w) => [opisZmiany(p, ch, data, w, przeciagniety)], { projectId: p.id, zmien: (x) => poZmianie(x, ch, data) });
  }

  return {
    projects,
    pending,
    // Zapis zadania na stronie projektu
    save: zapisz,
    question: pytanie && pytany && (
      <LeaveDialog
        project={pytany}
        mode={pytanie.cel}
        onCancel={() => setPytanie(null)}
        onConfirm={(leave) => {
          setPytanie(null);
          zmien(pytany, { ...pytanie.ch, leave }, pytanie.przeciagniety);
        }}
      />
    ),
    // Jedyne wejście dla zmiany stanu i usunięcia. Przy pytaniu nic się jeszcze nie zmienia, więc „Anuluj” zostawia kartę na miejscu.
    change: (p: Project, ch: QuickChange, przeciagniety = false) => {
      const cel = ch.kind === "delete" ? "delete" : ch.to;
      if (cel !== "wip" && leaveQuestion(p, cel)) setPytanie({ id: p.id, ch, cel, przeciagniety });
      else zmien(p, { ...ch, leave: ZOSTAW }, przeciagniety);
    },
    plan: (p: Project, slots: Slot[]) =>
      zapisz(
        p,
        JSON.stringify(slots),
        () => planAttention(p.id, slots),
        () => {
          const terminy = slots.map((s) => `${DNI[weekdayOf(s.date)]} ${dm(s.date)} ${formatClockTime(Math.floor(s.startMin / 60), s.startMin % 60, data.clock)}`);
          return [`Dodano ${bloki(slots.length)} „${p.title}”: ${terminy.slice(0, 3).join(", ")}${terminy.length > 3 ? ` i ${terminy.length - 3} więcej` : ""}`];
        },
      ),
  };
}

export function PortfolioView({ data: zSerwera }: { data: ProjectsData }) {
  const { projects, pending, question, change, plan } = useProjectSave(zSerwera);
  const data: ProjectsData = { ...zSerwera, projects };
  const [okno, setOkno] = useState<"add" | "areas" | null>(null);

  const [wybrany, setWybrany] = useState<string | null>(null);
  const [widok, setWidok] = useState<"table" | "board">("table");
  const [zakladka, setZakladka] = useState<ProjectStatus>("wip");
  const [szukane, setSzukane] = useState("");
  const [sort, setSort] = useState<ProjectSort>("condition");

  // Obszar bez projektów znika z filtra
  const obszar = projects.some((p) => p.areaId === wybrany) ? wybrany : null;
  const { top, rest } = filterAreas(data, obszar);
  const ile = (id: string) => projects.filter((p) => p.areaId === id).length;

  const fraza = szukane.trim();
  const nazwaObszaru = new Map(data.areas.map((a) => [a.id, a.name]));
  const wObszarze = projects.filter((p) => obszar === null || p.areaId === obszar);
  const ranga = new Map(wObszarze.map((p) => [p.id, KOLEJNOSC[condition(p, data.today).key]]));
  const poTerminie = (a: Project, b: Project) => (a.due ?? "9999").localeCompare(b.due ?? "9999");
  const poKondycji = (a: Project, b: Project) => ranga.get(a.id)! - ranga.get(b.id)!;
  const trafione = wObszarze
    .filter((p) => [p.title, p.repo, nazwaObszaru.get(p.areaId) ?? ""].some((x) => bezOgonkow(x).includes(bezOgonkow(fraza))))
    .sort((a, b) => (sort === "condition" ? poKondycji(a, b) || poTerminie(a, b) : poTerminie(a, b) || poKondycji(a, b)));
  const wiersze = trafione.filter((p) => p.status === zakladka);

  const odczyt = portfolioReadout(data);
  const [wToku, zagrozone, , , czas] = odczyt;
  const tydzien = weekLabel(viewRange("tydzien", data.today, data.weekStart).days.map((date) => ({ date })));
  const zIlu = `z ${projects.length} ${projects.length === 1 ? "projektu" : "projektów"}`;
  const szukasz = fraza ? ` · szukasz „${fraza}”` : "";

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        title="Projekty"
        webAction={
          <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => setOkno("add")}>
            <Plus aria-hidden="true" className="size-[15px]" />
            Dodaj projekt
          </Button>
        }
      />

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4", WEJSCIE)}>
          <div>
            <span className="kk">{`:: 01 · Projekty · portfel · tydz. ${tydzien}`}</span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              Projekty<span className="text-[#8a8a86]"> / portfel</span>
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
              {`${wToku.v} w toku · ${plPlural(Number(zagrozone.v), "zagrożony", "zagrożone", "zagrożonych")} · ${czas.v} z ${czas.u.slice(2)} w tym tygodniu`}
            </p>
          </div>
          <div className="flex min-w-0 items-center gap-1.5">
            <ToggleGroup type="single" aria-label="Obszar" value={obszar ?? "all"} onValueChange={(v) => v && setWybrany(v === "all" ? null : v)} className={cn(SEG, "min-w-0")}>
              {[{ id: "all", name: "Wszystkie" }, ...top].map((a) => (
                <ToggleGroupItem key={a.id} value={a.id} className={cn(SEG_ITEM, "min-w-0 shrink gap-1.5 text-sm")}>
                  <span className="truncate">{a.name}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">{a.id === "all" ? projects.length : ile(a.id)}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {rest.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="h-[34px] gap-1.5 border-black/10 bg-white hover:bg-[#f6f6f6] has-[>svg]:px-4">
                    Więcej
                    <ChevronDown aria-hidden="true" className="size-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[200px]")}>
                  {rest.map((a) => (
                    <DropdownMenuItem key={a.id} className={cn(POZYCJA, "justify-between")} onSelect={() => setWybrany(a.id)}>
                      <span className="truncate">{a.name}</span>
                      <span className="font-mono text-xs font-normal text-[#52525b]">{ile(a.id)}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <Button variant="ghost" size="icon-sm" aria-label="Edytuj obszary" title="Edytuj obszary" className="size-7 flex-none rounded-md text-muted-foreground" onClick={() => setOkno("areas")}>
              <Pencil aria-hidden="true" className="size-3.5" />
            </Button>
          </div>
        </div>

        <div className={cn("[animation-delay:40ms]", WEJSCIE)}>
          <LearnReadouts items={odczyt} label="Odczyt portfela" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <section aria-labelledby="pj-t" className={cn("@container/projekty min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs [animation-delay:80ms]", WEJSCIE)}>
              <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
                <span id="pj-t" className="kk whitespace-nowrap">
                  {":: 02 · "}
                  <b>Projekty</b>
                  {` · ${wObszarze.length}`}
                </span>
                <div className="flex min-w-0 items-center gap-2">
                  <label className="flex h-8 w-[220px] min-w-0 items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
                    <Search aria-hidden="true" className="size-3.5 flex-none" />
                    <input
                      placeholder="Szukaj projektu"
                      aria-label="Szukaj projektu"
                      value={szukane}
                      onChange={(e) => setSzukane(e.target.value)}
                      className="w-full min-w-0 border-0 bg-transparent px-0.5 text-[13px] text-[#18181b] outline-none placeholder:text-muted-foreground"
                    />
                  </label>
                  <ToggleGroup type="single" aria-label="Widok projektów" value={widok} onValueChange={(v) => v && setWidok(v as typeof widok)} className={cn(SEG, "flex-none")}>
                    <ToggleGroupItem value="table" className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]")}>
                      Tabela
                    </ToggleGroupItem>
                    <ToggleGroupItem value="board" className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]")}>
                      Tablica
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>
              </div>

              {widok === "board" ? (
                <ProjectsBoard data={data} projects={trafione} onChange={change} onDrop={(p, to) => change(p, { kind: "status", to }, true)} />
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-3">
                    <Tabs value={zakladka} onValueChange={(v) => setZakladka(v as ProjectStatus)}>
                      <TabsList aria-label="Stan projektów" className="h-auto! justify-start gap-0.5 rounded-[9px] bg-[#f0f0f2]">
                        {STANY.map((s) => (
                          <TabsTrigger
                            key={s}
                            value={s}
                            aria-controls="pj-lista"
                            className="h-7 flex-none cursor-pointer rounded-[7px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!"
                          >
                            {`${ZAKLADKI[s].nazwa} `}
                            <span className="ml-0.5 font-mono text-[11px] text-muted-foreground">{wObszarze.filter((p) => p.status === s).length}</span>
                          </TabsTrigger>
                        ))}
                      </TabsList>
                    </Tabs>
                    <span className="kk truncate">
                      {"sortuj: "}
                      <b>{sort === "condition" ? "kondycja, potem termin" : "termin"}</b>
                    </span>
                  </div>
                  <div id="pj-lista" role="tabpanel" aria-label={ZAKLADKI[zakladka].nazwa}>
                    {wiersze.length > 0 ? (
                      <ProjectsTable data={data} projects={wiersze} sort={sort} onSort={setSort} onChange={change} />
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 px-6 py-7 text-center">
                        <b>Nic tu nie ma</b>
                        <span className="text-[13px] leading-[18px] text-[#52525b]">{fraza ? `Brak projektów pasujących do „${fraza}”.` : ZAKLADKI[zakladka].pusto}</span>
                        {projects.length === 0 && (
                          <Button size="sm" variant="outline" className="mt-1 border-black/10 bg-white text-[13.5px]" onClick={() => setOkno("add")}>
                            Dodaj projekt
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}

              <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">
                {widok === "board"
                  ? `${trafione.length} ${zIlu} · przeciągnij kartę, żeby zmienić stan${szukasz}`
                  : `${wiersze.length} ${zIlu} · ${ZAKLADKI[zakladka].nazwa.toLowerCase()}${szukasz} · klik w nazwę otwiera stronę projektu`}
              </p>
            </section>

            <div className={cn("[animation-delay:120ms]", WEJSCIE)}>
              <Timeline data={data} areaId={obszar} />
            </div>
          </div>
          <PortfolioSide data={data} pending={pending} onPlan={plan} />
        </div>
      </div>

      {question}
      {okno === "add" && (
        <AddProjectDialog
          data={data}
          areaId={obszar}
          onClose={() => setOkno(null)}
          onSaved={(p) => {
            // Nowy projekt ma być widać, też gdy filtr pokazuje inny obszar
            setZakladka(p.status);
            setSzukane("");
            if (obszar !== p.areaId) setWybrany(null);
          }}
        />
      )}
      {okno === "areas" && <AreasDialog data={data} onClose={() => setOkno(null)} />}
    </div>
  );
}
