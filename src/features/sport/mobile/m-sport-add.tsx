"use client";

// Arkusz „Dodaj aktywność” (CMSportAdd): bieg, trening siłowy (z czipami szablonów) i inna aktywność.
// Siłownia i szablony otwierają okno planowania, nie startują treningu.
import { Activity, CircleDot, Dumbbell } from "lucide-react";

import { FormDialog } from "@/components/controls";
import type { TemplateWithItems } from "../load-sport";

const WIERSZ =
  "flex min-h-14 w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-1 py-2 text-left text-sm text-foreground outline-none focus-visible:shadow-focus";
const KAFEL = "grid size-10 flex-none place-items-center rounded-[10px]";

export function MSportAdd({
  templates,
  onRun,
  onGym,
  onActivity,
  onClose,
}: {
  templates: TemplateWithItems[];
  onRun: () => void;
  // null = pusty trening
  onGym: (templateId: string | null) => void;
  onActivity: () => void;
  onClose: () => void;
}) {
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title="Dodaj aktywność">
      <div className="flex flex-col pb-3">
        <button type="button" className={WIERSZ} onClick={onRun}>
          <span aria-hidden="true" className={`${KAFEL} bg-[rgba(245,158,11,.14)] text-[#b45309]`}>
            <Activity size={18} />
          </span>
          <span>
            <b className="block font-medium">Bieg</b>
            <span className="text-xs text-muted-foreground">dystans, czas, tempo</span>
          </span>
        </button>
        <button type="button" className={WIERSZ} onClick={() => onGym(null)}>
          <span aria-hidden="true" className={`${KAFEL} bg-black/[.06] text-[#404040]`}>
            <Dumbbell size={18} />
          </span>
          <span>
            <b className="block font-medium">Trening siłowy</b>
            <span className="text-xs text-muted-foreground">pusty albo z szablonu</span>
          </span>
        </button>
        {templates.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pb-2 pl-[56px]">
            {templates.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onGym(t.id)}
                className="h-11 cursor-pointer rounded-[10px] border border-border bg-white px-3.5 text-sm font-medium text-foreground outline-none focus-visible:shadow-focus"
              >
                {t.name}
              </button>
            ))}
          </div>
        )}
        <button type="button" className={WIERSZ} onClick={onActivity}>
          <span aria-hidden="true" className={`${KAFEL} bg-[rgba(124,58,237,.1)] text-[#6d28d9]`}>
            <CircleDot size={18} />
          </span>
          <span>
            <b className="block font-medium">Inna aktywność</b>
            <span className="text-xs text-muted-foreground">tenis, rower, joga, pole dance…</span>
          </span>
        </button>
      </div>
    </FormDialog>
  );
}
