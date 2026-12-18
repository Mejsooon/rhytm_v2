"use client";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { axisPct, condition, dm, daysBetween, milestoneLabel, milestoneState, projectAxis, type Condition, type Project, type ProjectsData } from "./model";
import { HEADER, PANEL, BUTTON } from "./portfolio-side";
import { BAR } from "./projects-table";

const PILL: Record<string, string> = { zrobiony: "bg-[#ecf5ee] text-[#2f5239]", "w toku": "bg-[#eef2fd] text-[#2643a8]", "po terminie": "bg-[#fdecec] text-[#b42318]" };
const DIAMOND: Partial<Record<Condition["key"], string>> = { risk: "border-[#c2410c]", late: "border-[#b42318]" };
const MARKER = "absolute top-[62px] inline-flex h-5 -translate-x-1/2 items-center rounded-[4px] px-1.5 font-mono text-[11px] whitespace-nowrap";
const DATE_LABEL = "absolute top-10 font-mono text-[11px] leading-[14px] whitespace-nowrap text-muted-foreground";

// onEdit undefined: a save is in progress
export function NoDates({ p, what, onEdit }: { p: Project; what: string; onEdit: (() => void) | undefined }) {
  const text = p.start && p.due ? "Termin jest przed startem. Popraw daty" : `Dodaj ${p.start ? "termin" : p.due ? "start" : "start i termin"}`;
  return (
    <div className="flex flex-col gap-2.5 px-6 pt-4 pb-1">
      <p className="m-0 text-[13px] leading-[18px] text-[#52525b]">{`${text}, żeby zobaczyć ${what}.`}</p>
      <Button variant="outline" size="sm" aria-haspopup="dialog" disabled={!onEdit} className={BUTTON} onClick={onEdit}>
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
  selected: string | null;
  onSelect: (id: string | null) => void;
  onEdit: (() => void) | undefined;
}) {
  const milestones = p.milestones.map((m) => ({ m, ...milestoneState(p, m, data.today) }));
  const range = p.start && p.due && p.due >= p.start ? `${dm(p.start)} → ${dm(p.due)} · ${plPlural(daysBetween(p.start, p.due) + 1, "dzień", "dni", "dni")}` : "";

  return (
    <section aria-labelledby="ms-t" className={cn(PANEL, "[animation-delay:80ms]")}>
      <div className={HEADER}>
        <span id="ms-t" className="kk whitespace-nowrap">
          {":: 02 · "}
          <b>Kamienie milowe</b>
          {` · ${milestones.filter((item) => item.label === "zrobiony").length}/${milestones.length} zrobione`}
        </span>
        <span className="kk whitespace-nowrap">{range}</span>
      </div>

      {projectAxis(p) ? <MilestoneAxis data={data} p={p} milestones={milestones} selected={selected} /> : <NoDates p={p} what="oś kamieni" onEdit={onEdit} />}

      {milestones.length === 0 ? (
        <p className="m-0 px-6 pt-3 pb-5 text-[13px] leading-[18px] text-[#52525b]">Projekt nie ma kamieni milowych. Dodasz je w „Edytuj”.</p>
      ) : (
        <div className="grid grid-cols-3 gap-3 px-6 pt-4 pb-5">
          {milestones.map(({ m, done, total, label }, i) => (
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
                <span className={cn("inline-flex h-[22px] flex-none items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium whitespace-nowrap", PILL[label] ?? "bg-[#f4f4f5] text-[#52525b]")}>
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
                  className={cn(BAR, "*:data-[slot=progress-indicator]:duration-500", label === "zrobiony" && "*:data-[slot=progress-indicator]:bg-[#2f5239]")}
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

type MilestoneItem = { m: Project["milestones"][number]; done: number; total: number; label: string };

function MilestoneAxis({ data, p, milestones, selected }: { data: ProjectsData; p: Project; milestones: MilestoneItem[]; selected: string | null }) {
  const { today } = data;
  const axis = projectAxis(p)!;
  const c = condition(p, today);
  const start = p.start!;
  const due = p.due!;

  const segments = milestones.map((item, i) => {
    const left = axisPct(axis, item.m.from);
    const next = milestones[i + 1] ? axisPct(axis, milestones[i + 1].m.from) : 100;
    const width = Math.max(1, axisPct(axis, item.m.to, 1) - left);
    // The caption ends before the next segment; near the right edge it is right-aligned
    return { ...item, left, width, caption: next > left ? next - left : width, onRight: left > 75 };
  });

  // Dates under the axis: start, milestone starts, due date and the axis end if it falls later; those too close are
  // skipped
  const dueLeft = axisPct(axis, due, 1);
  const beyondDue = axis.to > due;
  const dueOnRight = !beyondDue || dueLeft > 80;
  const dates: { text: string; left: number; onRight?: boolean }[] = dueLeft > 6 ? [{ text: dm(start), left: 0 }] : [];
  for (const { m, left } of segments.slice(1)) {
    if (left - (dates.at(-1)?.left ?? -100) > 6 && Math.abs(dueLeft - left) > 14 && left < 88) dates.push({ text: dm(m.from), left });
  }
  dates.push({ text: `${dm(due)} · termin`, left: dueLeft, onRight: dueOnRight });
  if (beyondDue && dueLeft < 93) dates.push({ text: dm(axis.to), left: 100, onRight: true });

  // Before the start and after the project is finished "dziś" is off the axis; after the due date it stands at its end
  const todayLeft = today >= axis.from && (today <= axis.to || p.status !== "done") ? axisPct(axis, today, 0.5) : null;
  const forecastLeft = c.forecast ? axisPct(axis, c.forecast, 0.5) : null;
  // Label centres (widths in % of the axis at 1440 px): they stay within the axis and do not overlap
  let todayLabelLeft = Math.max(5.5, Math.min(94.5, todayLeft ?? 0));
  let forecastLabelLeft = Math.max(7.5, Math.min(92.5, forecastLeft ?? 0));
  if (todayLeft !== null && forecastLeft !== null && forecastLabelLeft - todayLabelLeft < 14) {
    todayLabelLeft = Math.max(5.5, Math.min(78.5, Math.max(forecastLabelLeft - 14, todayLeft - 5)));
    forecastLabelLeft = Math.max(forecastLabelLeft, todayLabelLeft + 14);
  }

  return (
    <div
      role="img"
      aria-label={`Oś projektu ${dm(start)}–${dm(due)}: ${milestones.map((item) => `${item.m.name} ${item.done}/${item.total}`).join(", ") || "bez kamieni"}${todayLeft === null ? "" : `; dziś ${dm(today)}`}${
        c.forecast ? `; prognoza ${dm(c.forecast)}` : ""
      }`}
      className="relative mx-6 mt-5 h-[84px]"
    >
      {segments.length === 0 && <span className="absolute inset-x-0.5 top-[22px] h-2 rounded-full bg-black/[.06]" />}
      {segments.map((o) => (
        <span key={o.m.id}>
          <span
            className={cn("absolute top-0 flex overflow-hidden px-0.5 font-mono text-[11px] leading-[14px] tracking-[.06em] whitespace-pre text-muted-foreground uppercase", o.onRight && "justify-end")}
            style={{ left: `${o.left}%`, width: `${o.caption}%` }}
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
      {dates.map((d, i) => (
        <span key={i} className={cn(DATE_LABEL, d.onRight && "-translate-x-full")} style={{ left: `${d.left}%` }}>
          {d.text}
        </span>
      ))}
      {todayLeft !== null && (
        <>
          <span className="absolute top-3.5 z-2 h-[50px] border-l-[1.5px] border-[#18181b]" style={{ left: `${todayLeft}%` }} />
          <span className={cn(MARKER, "bg-[#18181b] text-[#fafafa]")} style={{ left: `${todayLabelLeft}%` }}>{`dziś ${dm(today)}`}</span>
        </>
      )}
      {forecastLeft !== null && (
        <>
          <span className={cn("absolute top-5 z-3 -ml-1.5 size-3 rotate-45 rounded-[2px] border-2 border-[#3f7350] bg-white", DIAMOND[c.key])} style={{ left: `${forecastLeft}%` }} />
          <span
            className={cn(MARKER, "bg-[#edf4ef] text-[#2f5239]", c.key === "risk" && "bg-[#fff7ed] text-[#c2410c]", c.key === "late" && "bg-[#fdecec] text-[#b42318]")}
            style={{ left: `${forecastLabelLeft}%` }}
          >{`prognoza ${dm(c.forecast!)}`}</span>
        </>
      )}
    </div>
  );
}
