// Projekt i kamień przy zadaniu bloku na Dziś (CMTodayFlow .lg-pt); zadanie spoza projektu nie ma odnośnika
import Link from "next/link";

import type { CalendarData } from "@/features/calendar/load-calendar";
import { projectDot } from "@/features/calendar/project-field";

export function ProjectTaskLink({ source }: { source: NonNullable<CalendarData["projectTasks"]> extends Map<string, infer T> ? T | undefined : never }) {
  if (!source) return null;
  const { project, milestone } = source;
  return (
    <Link
      href={`/projekty/${project.id}`}
      title="Zadanie z projektu, odhaczone tutaj jest zrobione też w projekcie"
      className="inline-flex min-w-0 items-center gap-1.5 rounded-[4px] text-xs text-[#52525b] underline-offset-[3px] outline-none hover:underline focus-visible:shadow-focus"
    >
      <i aria-hidden="true" className="size-[7px] flex-none rounded-[2px]" style={{ background: projectDot(project) }} />
      <span className="truncate">{milestone ? `${project.title} · ${milestone}` : project.title}</span>
    </Link>
  );
}
