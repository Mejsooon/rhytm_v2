"use client";

// 02 · Kamienie milowe (CMProject .ms-ax, .ms-tl): odcinki na osi projektu, dziś i prognoza; kafelki filtrują zadania
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { axisPct, condition, dm, dniOd, milestoneLabel, milestoneState, projectAxis, type Condition, type Project, type ProjectsData } from "./model";
import { NAGLOWEK, PANEL, PRZYCISK } from "./portfolio-side";
import { PASEK } from "./projects-table";

const PIGULKA: Record<string, string> = { zrobiony: "bg-[#ecf5ee] text-[#2f5239]", "w toku": "bg-[#eef2fd] text-[#2643a8]", "po terminie": "bg-[#fdecec] text-[#b42318]" };
const ROMB: Partial<Record<Condition["key"], string>> = { risk: "border-[#c2410c]", late: "border-[#b42318]" };
const ZNACZNIK = "absolute top-[62px] inline-flex h-5 -translate-x-1/2 items-center rounded-[4px] px-1.5 font-mono text-[11px] whitespace-nowrap";
const DATA = "absolute top-10 font-mono text-[11px] leading-[14px] whitespace-nowrap text-muted-foreground";

// W miejscu osi i wykresu, gdy brakuje dat. onEdit undefined: trwa zapis
export function BrakDat({ p, co, onEdit }: { p: Project; co: string; onEdit: (() => void) | undefined }) {
  const tekst = p.start && p.due ? "Termin jest przed startem. Popraw daty" : `Dodaj ${p.start ? "termin" : p.due ? "start" : "start i termin"}`;
  return (
    <div className="flex flex-col gap-2.5 px-6 pt-4 pb-1">
      <p className="m-0 text-[13px] leading-[18px] text-[#52525b]">{`${tekst}, żeby zobaczyć ${co}.`}</p>
      <Button variant="outline" size="sm" aria-haspopup="dialog" disabled={!onEdit} className={PRZYCISK} onClick={onEdit}>
        Edytuj
      </Button>
    </div>
  );
}

export function Milestones({
  data,
  project: p,
  selected,
  onSelect,
  onEdit,
}: {
  data: ProjectsData;
  project: Project;
  // id kamienia z filtra zadań, null = wszystkie
  selected: string | null;
  onSelect: (id: string | null) => void;
  onEdit: (() => void) | undefined;
}) {
  const kamienie = p.milestones.map((m) => ({ m, ...milestoneState(p, m, data.today) }));
  const zakres = p.start && p.due && p.due >= p.start ? `${dm(p.start)} → ${dm(p.due)} · ${plPlural(dniOd(p.start, p.due) + 1, "dzień", "dni", "dni")}` : "";

  return (
    <section aria-labelledby="ms-t" className={cn(PANEL, "[animation-delay:80ms]")}>
      <div className={NAGLOWEK}>
        <span id="ms-t" className="kk whitespace-nowrap">
          {":: 02 · "}
          <b>Kamienie milowe</b>
          {` · ${kamienie.filter((k) => k.label === "zrobiony").length}/${kamienie.length} zrobione`}
        </span>
        <span className="kk whitespace-nowrap">{zakres}</span>
      </div>

      {projectAxis(p) ? <Os data={data} p={p} kamienie={kamienie} selected={selected} /> : <BrakDat p={p} co="oś kamieni" onEdit={onEdit} />}

      {kamienie.length === 0 ? (
        <p className="m-0 px-6 pt-3 pb-5 text-[13px] leading-[18px] text-[#52525b]">Projekt nie ma kamieni milowych. Dodasz je w „Edytuj”.</p>
      ) : (
        <div className="grid grid-cols-3 gap-3 px-6 pt-4 pb-5">
          {kamienie.map(({ m, done, total, label }, i) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={selected === m.id}
              aria-label={`Filtruj zadania: ${m.name}`}
              onClick={() => onSelect(selected === m.id ? null : m.id)}
              className="flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-[8px] border border-black/[.07] bg-white px-3.5 py-3 text-left transition-[border-color,background] duration-150 outline-none hover:bg-[#fafaf8] focus-visible:shadow-focus aria-pressed:border-[#3f7350] aria-pressed:bg-[#f6faf7] aria-pressed:shadow-[inset_0_0_0_1px_#3f7350]"
            >
              <span className="flex w-full items-center justify-between gap-1">
                <span title={`${dm(m.from)}–${dm(m.to)}`} className="kk truncate tracking-[.03em]">{`K${i + 1} · ${dm(m.from)}–${dm(m.to)}`}</span>
                <span className={cn("inline-flex h-[22px] flex-none items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium whitespace-nowrap", PIGULKA[label] ?? "bg-[#f4f4f5] text-[#52525b]")}>
                  <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
                  {label}
                </span>
              </span>
              <b title={m.name} className="w-full truncate text-[15px] leading-5 font-semibold">
                {m.name}
              </b>
              <span className="flex w-full items-center gap-2.5">
                <Progress
                  aria-hidden="true"
                  value={total ? (done / total) * 100 : 0}
                  className={cn(PASEK, "*:data-[slot=progress-indicator]:duration-500", label === "zrobiony" && "*:data-[slot=progress-indicator]:bg-[#2f5239]")}
                />
                <span className="font-mono text-xs leading-5 whitespace-nowrap text-[#52525b]">
                  <b className="font-medium text-[#18181b]">{done}</b>
                  {` / ${total}`}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

type Kamien = { m: Project["milestones"][number]; done: number; total: number; label: string };

function Os({ data, p, kamienie, selected }: { data: ProjectsData; p: Project; kamienie: Kamien[]; selected: string | null }) {
  const { today } = data;
  const os = projectAxis(p)!;
  const c = condition(p, today);
  const start = p.start!;
  const due = p.due!;

  const odcinki = kamienie.map((k, i) => {
    const left = axisPct(os, k.m.from);
    const nastepny = kamienie[i + 1] ? axisPct(os, kamienie[i + 1].m.from) : 100;
    const width = Math.max(1, axisPct(os, k.m.to, 1) - left);
    // Podpis kończy się przed następnym odcinkiem; przy prawym brzegu stoi po prawej
    return { ...k, left, width, podpis: nastepny > left ? nastepny - left : width, zPrawej: left > 75 };
  });

  // Daty pod osią: start, początki kamieni, termin i koniec osi, jeśli wypada po nim; za bliskie pomijamy
  const termin = axisPct(os, due, 1);
  const dalej = os.to > due;
  const terminZPrawej = !dalej || termin > 80;
  const daty: { tekst: string; left: number; zPrawej?: boolean }[] = termin > 6 ? [{ tekst: dm(start), left: 0 }] : [];
  for (const { m, left } of odcinki.slice(1)) {
    if (left - (daty.at(-1)?.left ?? -100) > 6 && Math.abs(termin - left) > 14 && left < 88) daty.push({ tekst: dm(m.from), left });
  }
  daty.push({ tekst: `${dm(due)} · termin`, left: termin, zPrawej: terminZPrawej });
  if (dalej && termin < 93) daty.push({ tekst: dm(os.to), left: 100, zPrawej: true });

  // Przed startem i po oddaniu „dziś” leży poza osią; po terminie stoi na jej końcu
  const dzis = today >= os.from && (today <= os.to || p.status !== "done") ? axisPct(os, today, 0.5) : null;
  const prognoza = c.forecast ? axisPct(os, c.forecast, 0.5) : null;
  // Środki etykiet (szerokości w % osi na 1440 px): nie wychodzą poza oś i nie nachodzą na siebie
  let eDzis = Math.max(5.5, Math.min(94.5, dzis ?? 0));
  let ePrognoza = Math.max(7.5, Math.min(92.5, prognoza ?? 0));
  if (dzis !== null && prognoza !== null && ePrognoza - eDzis < 14) {
    eDzis = Math.max(5.5, Math.min(78.5, Math.max(ePrognoza - 14, dzis - 5)));
    ePrognoza = Math.max(ePrognoza, eDzis + 14);
  }

  return (
    <div
      role="img"
      aria-label={`Oś projektu ${dm(start)}–${dm(due)}: ${kamienie.map((k) => `${k.m.name} ${k.done}/${k.total}`).join(", ") || "bez kamieni"}${dzis === null ? "" : `; dziś ${dm(today)}`}${
        c.forecast ? `; prognoza ${dm(c.forecast)}` : ""
      }`}
      className="relative mx-6 mt-5 h-[84px]"
    >
      {odcinki.length === 0 && <span className="absolute inset-x-0.5 top-[22px] h-2 rounded-full bg-black/[.06]" />}
      {odcinki.map((o) => (
        <span key={o.m.id}>
          <span
            className={cn("absolute top-0 flex overflow-hidden px-0.5 font-mono text-[11px] leading-[14px] tracking-[.06em] whitespace-pre text-muted-foreground uppercase", o.zPrawej && "justify-end")}
            style={{ left: `${o.left}%`, width: `${o.podpis}%` }}
          >
            <span className="truncate">{milestoneLabel(o.m, p.milestones)}</span>
            {" · "}
            <b className="flex-none font-medium text-[#18181b]">{`${o.done}/${o.total}`}</b>
          </span>
          <span
            className={cn("absolute top-[22px] h-2 overflow-hidden rounded-full bg-black/[.06]", selected === o.m.id && "shadow-[0_0_0_2px_#fff,0_0_0_3px_#3f7350]")}
            style={{ left: `calc(${o.left}% + 2px)`, width: `max(2px, ${o.width}% - 4px)` }}
          >
            <i
              className={cn(
                "absolute inset-y-0 left-0 animate-[rh-fill_.8s_cubic-bezier(.16,1,.3,1)_backwards] rounded-full transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]",
                o.label === "zrobiony" ? "bg-[#2f5239]" : "bg-[#3f7350]",
              )}
              style={{ width: `${o.total ? (o.done / o.total) * 100 : 0}%` }}
            />
          </span>
        </span>
      ))}
      {daty.map((d, i) => (
        <span key={i} className={cn(DATA, d.zPrawej && "-translate-x-full")} style={{ left: `${d.left}%` }}>
          {d.tekst}
        </span>
      ))}
      {dzis !== null && (
        <>
          <span className="absolute top-3.5 z-2 h-[50px] border-l-[1.5px] border-[#18181b]" style={{ left: `${dzis}%` }} />
          <span className={cn(ZNACZNIK, "bg-[#18181b] text-[#fafafa]")} style={{ left: `${eDzis}%` }}>{`dziś ${dm(today)}`}</span>
        </>
      )}
      {prognoza !== null && (
        <>
          <span className={cn("absolute top-5 z-3 -ml-1.5 size-3 rotate-45 rounded-[2px] border-2 border-[#3f7350] bg-white", ROMB[c.key])} style={{ left: `${prognoza}%` }} />
          <span
            className={cn(ZNACZNIK, "bg-[#edf4ef] text-[#2f5239]", c.key === "risk" && "bg-[#fff7ed] text-[#c2410c]", c.key === "late" && "bg-[#fdecec] text-[#b42318]")}
            style={{ left: `${ePrognoza}%` }}
          >{`prognoza ${dm(c.forecast!)}`}</span>
        </>
      )}
    </div>
  );
}
