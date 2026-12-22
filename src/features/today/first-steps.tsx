"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { LandscapeStrip } from "@/components/brand/landscape-strip";
import { SectionCard } from "@/components/section-card";
import { Button as UiButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { rowsForm } from "@/features/pages/rows-label";
import type { ActionResult } from "@/lib/action-result";
import { setFirstStep, setFirstStepsHidden } from "./actions";
import type { FirstStepKey, FirstStepsState } from "./first-steps-model";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const BTN_S = "h-8 px-3";

// `href` = its page; a step without it opens a dialog on Today
const STEPS: { k: FirstStepKey; title: string; sub: string; cta: string; href?: string }[] = [
  { k: "blok", title: "Dodaj pierwszy blok", sub: "Zaplanuj czas i wpisz zadania na ten blok.", cta: "Dodaj blok" },
  { k: "nawyk", title: "Utwórz pierwszy nawyk", sub: "Codziennie albo w wybrane dni tygodnia.", cta: "Dodaj nawyk" },
  { k: "sen", title: "Zapisz pierwszą noc", sub: "Godzina zaśnięcia i pobudki.", cta: "Zapisz sen" },
  { k: "trening", title: "Zapisz trening", sub: "Bieg albo siłownia. Pojawi się też w kalendarzu.", cta: "Zapisz trening", href: "/sport" },
  { k: "push", title: "Włącz przypomnienia", sub: "5 minut przed blokiem i o porze nawyku.", cta: "Włącz", href: "/ustawienia/powiadomienia" },
];

export function FirstSteps({
  done,
  onOpen,
  num = "02",
  landscape = false,
}: {
  done: FirstStepsState;
  num?: string;
  landscape?: boolean;
  onOpen: (step: "blok" | "nawyk" | "sen") => void;
}) {
  const router = useRouter();
  // Manual clicks show at once; after a refresh they come from the server
  const [manual, setManual] = useState<Partial<Record<FirstStepKey, boolean>>>({});
  const [isHidden, setIsHidden] = useState(false);
  const isDone = (k: FirstStepKey) => manual[k] ?? done[k] ?? false;
  const steps = STEPS.filter((s) => done[s.k] !== undefined);
  const doneCount = steps.filter((s) => isDone(s.k)).length;

  async function save(action: () => Promise<ActionResult>, undo: () => void) {
    const result = await action().catch(() => null);
    if (result?.ok) {
      router.refresh();
      return;
    }
    undo();
    toast.error(result?.message ?? SAVE_ERROR);
  }

  function setHidden(hide: boolean) {
    setIsHidden(hide);
    // No refresh when hiding: the bar with "Pokaż" has to stay on the screen
    void setFirstStepsHidden(hide)
      .catch(() => null)
      .then((result) => {
        if (result?.ok) return;
        setIsHidden(!hide);
        toast.error(result?.message ?? SAVE_ERROR);
      });
  }

  if (isHidden) {
    return (
      <div role="status" className="flex items-start gap-2.5 rounded-lg border border-black/[.07] bg-black/[.02] px-3 py-2.5 text-[13.5px] text-[#3f3f46]">
        <span className="flex-1">Lista „Pierwsze kroki” jest ukryta. Wrócisz do niej z menu Pomoc i opinie.</span>
        <UiButton variant="outline" size="sm" className={BTN_S} onClick={() => setHidden(false)}>
          Pokaż
        </UiButton>
      </div>
    );
  }

  const remaining = steps.length - doneCount;
  const form = rowsForm(remaining);
  const note =
    remaining === 0
      ? "Gotowe. Możesz ukryć tę listę."
      : `Jeszcze ${remaining} ${form === "one" ? "krok" : form === "few" ? "kroki" : "kroków"} do pełnego ekranu „Dziś”.`;

  return (
    <SectionCard
      num={num}
      name="Pierwsze kroki"
      top={landscape && <LandscapeStrip time="dawn" className="rounded-t-[11px]" />}
      meta={<b>{`${doneCount} z ${steps.length}`}</b>}
      side={
        <UiButton variant="ghost" size="sm" className={BTN_S} onClick={() => setHidden(true)}>
          Ukryj
        </UiButton>
      }
    >
      <div className="flex flex-col gap-2 px-6 py-4">
        <Progress
          aria-label="Postęp pierwszych kroków"
          value={(100 * doneCount) / steps.length}
          className="bg-[rgba(63,115,80,.2)] *:data-[slot=progress-indicator]:bg-[#3f7350]"
        />
        <span className="text-[13px] text-muted-foreground">{note}</span>
      </div>
      <ol className="m-0 list-none p-0">
        {steps.map((s) => {
          const checked = isDone(s.k);
          return (
            <li
              key={s.k}
              className="grid min-h-14 grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 border-t border-black/[.07] px-6 first:border-t-0"
            >
              <Checkbox
                checked={checked}
                aria-label={`${checked ? "Odznacz" : "Oznacz jako zrobione"}: ${s.title}`}
                onCheckedChange={() => {
                  setManual((r) => ({ ...r, [s.k]: !checked }));
                  void save(
                    () => setFirstStep(s.k, !checked),
                    () => setManual((r) => ({ ...r, [s.k]: checked })),
                  );
                }}
                className="size-4 cursor-pointer rounded-[4px] bg-white data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] data-[state=checked]:text-white"
              />
              <span className="min-w-0">
                <b className={`block font-medium ${checked ? "text-muted-foreground" : "text-[#18181b]"}`}>{s.title}</b>
                <small className="block text-[12.5px] text-muted-foreground">{s.sub}</small>
              </span>
              {checked ? (
                <span className="inline-flex h-[22px] items-center gap-1.5 rounded-[4px] bg-[rgba(63,115,80,.1)] px-2 text-xs font-medium whitespace-nowrap text-[#2f5239]">
                  <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
                  Zrobione
                </span>
              ) : s.href ? (
                <UiButton asChild variant="outline" size="sm" className={BTN_S}>
                  <Link href={s.href}>{s.cta}</Link>
                </UiButton>
              ) : (
                <UiButton variant="outline" size="sm" className={BTN_S} onClick={() => onOpen(s.k as "blok" | "nawyk" | "sen")}>
                  {s.cta}
                </UiButton>
              )}
            </li>
          );
        })}
      </ol>
    </SectionCard>
  );
}
