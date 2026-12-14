"use client";

// „02 · Pierwsze kroki” na Dziś wg CMEmptyToday (.pn, .st-l, .bdg, .alrt; spec makiety §6), 5 kroków.
// Każdy krok zalicza się z danych albo ręcznie. Na shadcn (Progress, Checkbox, Button).
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button as UiButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { rowsForm } from "@/features/pages/rows-label";
import type { ActionResult } from "@/lib/action-result";
import { setFirstStep, setFirstStepsHidden } from "./actions";
import type { FirstStepKey } from "./first-steps-model";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
// .btn.s z makiety (32 px)
const BTN_S = "h-8 px-3";

// Teksty z makiety NWEmptyToday (plus krok „Dodaj moduł”, którego makieta nie ma); `href` = strona,
// bez niego krok otwiera okno na Dziś.
const KROKI: { k: FirstStepKey; title: string; sub: string; cta: string; href?: string }[] = [
  { k: "profil", title: "Uzupełnij profil", sub: "Nazwa, waga i wzrost do liczenia kcal treningów.", cta: "Otwórz", href: "/ustawienia/ogolne" },
  { k: "blok", title: "Dodaj pierwszy blok w kalendarzu", sub: "Zaplanuj czas i wpisz zadania na ten blok.", cta: "Dodaj blok" },
  { k: "nawyk", title: "Utwórz pierwszy nawyk", sub: "Codziennie albo w wybrane dni tygodnia.", cta: "Dodaj nawyk" },
  { k: "trening", title: "Zapisz trening", sub: "Bieg albo siłownia. Pojawi się też w kalendarzu.", cta: "Zapisz trening" },
  { k: "push", title: "Włącz powiadomienia", sub: "Przypomnienia nawyków, start bloku, odnowienia.", cta: "Włącz", href: "/ustawienia/powiadomienia" },
];

export function FirstSteps({
  done,
  onOpen,
  num = "02",
}: {
  done: Record<FirstStepKey, boolean>;
  num?: string;
  onOpen: (krok: "blok" | "nawyk" | "trening") => void;
}) {
  const router = useRouter();
  // Ręczne kliknięcia widać od razu; po odświeżeniu przychodzą już z serwera
  const [reczne, setReczne] = useState<Partial<Record<FirstStepKey, boolean>>>({});
  const [ukryta, setUkryta] = useState(false);
  const zrobione = (k: FirstStepKey) => reczne[k] ?? done[k];
  const kroki = KROKI;
  const ile = kroki.filter((s) => zrobione(s.k)).length;

  async function zapisz(akcja: () => Promise<ActionResult>, cofnij: () => void) {
    const wynik = await akcja().catch(() => null);
    if (wynik?.ok) {
      router.refresh();
      return;
    }
    cofnij();
    toast.error(wynik?.message ?? BLAD_ZAPISU);
  }

  function ukryj(czy: boolean) {
    setUkryta(czy);
    // Bez odświeżenia przy ukrywaniu: pasek z „Pokaż” ma zostać na ekranie
    void setFirstStepsHidden(czy)
      .catch(() => null)
      .then((wynik) => {
        if (wynik?.ok) return;
        setUkryta(!czy);
        toast.error(wynik?.message ?? BLAD_ZAPISU);
      });
  }

  if (ukryta) {
    return (
      <div role="status" className="flex items-start gap-2.5 rounded-lg border border-black/[.07] bg-black/[.02] px-3 py-2.5 text-[13.5px] text-[#3f3f46]">
        <span className="flex-1">Lista „Pierwsze kroki” jest ukryta. Wrócisz do niej z menu Pomoc i opinie.</span>
        <UiButton variant="outline" size="sm" className={BTN_S} onClick={() => ukryj(false)}>
          Pokaż
        </UiButton>
      </div>
    );
  }

  const zostalo = kroki.length - ile;
  const forma = rowsForm(zostalo);
  const notatka =
    zostalo === 0
      ? "Gotowe. Możesz ukryć tę listę."
      : `Jeszcze ${zostalo} ${forma === "one" ? "krok" : forma === "few" ? "kroki" : "kroków"} do pełnego ekranu „Dziś”.`;

  return (
    <section aria-label="Pierwsze kroki" className="min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
        <span className="kk whitespace-nowrap">
          :: {num} · <b>Pierwsze kroki</b> · <b className="font-mono">{`${ile} z ${kroki.length}`}</b> · ok. 5 minut
        </span>
        <UiButton variant="ghost" size="sm" className={BTN_S} onClick={() => ukryj(true)}>
          Ukryj
        </UiButton>
      </div>
      <div className="flex flex-col gap-2 px-6 py-4">
        <Progress
          aria-label="Postęp pierwszych kroków"
          value={(100 * ile) / kroki.length}
          className="bg-[rgba(63,115,80,.2)] *:data-[slot=progress-indicator]:bg-[#3f7350]"
        />
        <span className="text-[13px] text-[#71717a]">{notatka}</span>
      </div>
      <ol className="m-0 list-none p-0">
        {kroki.map((s) => {
          const jest = zrobione(s.k);
          return (
            <li
              key={s.k}
              className="grid min-h-14 grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 border-t border-black/[.07] px-6"
            >
              <Checkbox
                checked={jest}
                aria-label={`${jest ? "Odznacz" : "Oznacz jako zrobione"}: ${s.title}`}
                onCheckedChange={() => {
                  setReczne((r) => ({ ...r, [s.k]: !jest }));
                  void zapisz(
                    () => setFirstStep(s.k, !jest),
                    () => setReczne((r) => ({ ...r, [s.k]: jest })),
                  );
                }}
                className="size-4 cursor-pointer rounded-[4px] border-[#e4e4e7] bg-white data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] data-[state=checked]:text-white"
              />
              <span className="min-w-0">
                <b className={`block font-medium ${jest ? "text-[#71717a]" : "text-[#18181b]"}`}>{s.title}</b>
                <small className="block text-[12.5px] text-[#71717a]">{s.sub}</small>
              </span>
              {jest ? (
                <span className="inline-flex h-[22px] items-center gap-1.5 rounded-[4px] bg-[rgba(63,115,80,.1)] px-2 text-xs font-medium whitespace-nowrap text-[#2f5239]">
                  <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
                  Zrobione
                </span>
              ) : s.href ? (
                <UiButton asChild variant="outline" size="sm" className={BTN_S}>
                  <Link href={s.href}>{s.cta}</Link>
                </UiButton>
              ) : (
                <UiButton variant="outline" size="sm" className={BTN_S} onClick={() => onOpen(s.k as "blok" | "nawyk" | "trening")}>
                  {s.cta}
                </UiButton>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
