"use client";

// „Pierwsze kroki” na Dziś wg CMEmptyToday (5 kroków, bez „Dodaj moduł”).
// Każdy krok zalicza się z danych albo ręcznie. Na shadcn (Card, Badge, Progress, Checkbox, Button).
import { useState } from "react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Info } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button as UiButton } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { rowsForm } from "@/features/pages/rows-label";
import type { ActionResult } from "@/lib/action-result";
import { setFirstStep, setFirstStepsHidden } from "./actions";
import type { FirstStepKey } from "./first-steps-model";
import { wejscie } from "./wejscie";

// Card z wejściem przez motion (makieta CMToday: .rise .6s, opóźnienia kolejnych kart)
const RuchomaKarta = motion.create(Card);

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
// .btn.s z makiety na przycisku shadcn (web)
const BTN_S =
  "h-[30px] rounded-[8px] px-2.5 text-[13px] text-[#18181b] shadow-none has-[>svg]:px-2.5 hover:bg-[#f4f4f5] hover:text-[#18181b]";
const BTN_OBW = "border-[#e4e4e7] bg-white";

// Teksty z makiety NWEmptyToday (plus krok „Dodaj moduł”, którego makieta nie ma); `href` = strona,
// bez niego krok otwiera okno na Dziś. `ini` i `ton` to kolorowa ikona z inicjałami jak w tabelach.
const KROKI: { k: FirstStepKey; ini: string; ton: string; title: string; sub: string; cta: string; href?: string }[] = [
  { k: "profil", ini: "PR", ton: "bg-[#f4f4f5] text-[#3f3f46]", title: "Uzupełnij profil", sub: "Nazwa, waga i wzrost do liczenia kcal biegów.", cta: "Otwórz", href: "/ustawienia" },
  { k: "blok", ini: "BL", ton: "bg-[#eff6ff] text-[#1d4ed8]", title: "Dodaj pierwszy blok w kalendarzu", sub: "Zaplanuj czas i wpisz zadania na ten blok.", cta: "Dodaj blok" },
  { k: "nawyk", ini: "NA", ton: "bg-[#f1f6f2] text-[#2f5239]", title: "Utwórz pierwszy nawyk", sub: "Codziennie albo w wybrane dni tygodnia.", cta: "Dodaj nawyk" },
  { k: "trening", ini: "TR", ton: "bg-[#fff1e8] text-[#c2410c]", title: "Zapisz trening", sub: "Bieg albo siłownia. Pojawi się też w kalendarzu.", cta: "Zapisz bieg" },
  { k: "push", ini: "PO", ton: "bg-[#fef6e0] text-[#92400e]", title: "Włącz powiadomienia", sub: "Przypomnienia nawyków, start bloku, odnowienia.", cta: "Włącz", href: "/ustawienia/powiadomienia" },
  // Klucz „strona” zostaje (zapisane odhaczenia w profilu); krok to teraz dodanie modułu, na webie i telefonie ten sam ekran
  { k: "strona", ini: "MO", ton: "bg-[#f4f4f5] text-[#3f3f46]", title: "Dodaj moduł", sub: "Książki, Projekty albo Strony WWW.", cta: "Wybierz moduł", href: "/wiecej/moduly" },
];

export function FirstSteps({
  done,
  onOpen,
}: {
  done: Record<FirstStepKey, boolean>;
  onOpen: (krok: "blok" | "nawyk" | "trening") => void;
}) {
  const router = useRouter();
  // Ręczne kliknięcia widać od razu; po odświeżeniu przychodzą już z serwera
  const [reczne, setReczne] = useState<Partial<Record<FirstStepKey, boolean>>>({});
  const [ukryta, setUkryta] = useState(false);
  const zrobione = (k: FirstStepKey) => reczne[k] ?? done[k];
  // Bez kroku „Dodaj moduł” (spec „Dziś v3”)
  const kroki = KROKI.filter((s) => s.k !== "strona");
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
      <div role="status" className="flex items-center gap-2.5 rounded-[12px] border border-[#e4e4e7] bg-white px-3.5 py-3 text-[13px] text-[#3f3f46]">
        <Info size={16} aria-hidden="true" className="flex-none" />
        <span className="flex-1">Lista „Pierwsze kroki” jest ukryta. Wrócisz do niej z menu Pomoc i opinie.</span>
        <UiButton variant="outline" size="sm" className={`${BTN_S} ${BTN_OBW}`} onClick={() => ukryj(false)}>
          Pokaż
        </UiButton>
      </div>
    );
  }
  if (ile === kroki.length) return null;

  const zostalo = kroki.length - ile;
  const forma = rowsForm(zostalo);
  const notatka = `Jeszcze ${zostalo} ${forma === "one" ? "krok" : forma === "few" ? "kroki" : "kroków"} do pełnego ekranu „Dziś”.`;

  // .card z .ch, .trk i listą .steps (CMEmptyToday)
  return (
    <RuchomaKarta
      role="region"
      aria-labelledby="pierwsze-kroki"
      className="gap-0 rounded-[14px] border-[#ececef] bg-white py-0 shadow-[0_1px_2px_rgba(16,24,40,.04)]"
      {...wejscie(0.06)}
    >
      <CardHeader className="flex items-center justify-between gap-2 px-[18px] pt-4 pb-1">
        <CardTitle role="heading" aria-level={2} className="m-0 flex items-center text-[15px] leading-5 font-semibold">
          <span id="pierwsze-kroki">Pierwsze kroki</span>
          <Badge className="ml-1.5 h-5 min-w-5 rounded-[6px] bg-[#f4f4f5] px-1.5 py-0 text-xs text-[#52525b] tabular-nums">
            {`${ile} z ${kroki.length}`}
          </Badge>
        </CardTitle>
        <CardAction className="flex items-center gap-2 self-center">
          <span className="text-xs text-[#52525b]">ok. 5 minut</span>
          <UiButton variant="ghost" size="sm" className={BTN_S} onClick={() => ukryj(true)}>
            Ukryj
          </UiButton>
        </CardAction>
      </CardHeader>
      <CardContent className="px-[18px] pt-1.5 pb-1">
        <Progress
          aria-label="Postęp pierwszych kroków"
          value={ile}
          max={kroki.length}
          className="h-1.5 bg-[#eef3ef] [&>*]:rounded-full [&>*]:bg-[#3f7350] [&>*]:duration-600 motion-reduce:[&>*]:transition-none"
        />
        <p className="m-0 mt-1.5 text-xs text-[#52525b]">{notatka}</p>
      </CardContent>
      <ol className="m-0 mt-2 list-none px-2.5 pt-0 pb-2.5">
        {kroki.map((s) => {
          const jest = zrobione(s.k);
          return (
            <li key={s.k} className="flex items-center gap-3 border-t border-[#f4f4f5] px-2 py-2.5">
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
                className="size-5 flex-none cursor-pointer rounded-[6px] border-[1.5px] border-[#c4c4cc] bg-white shadow-none focus-visible:ring-0 focus-visible:shadow-focus data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] data-[state=checked]:text-white [&_svg]:size-3 [&_svg]:stroke-3"
              />
              <span className="min-w-0 flex-1">
                <b className={`block font-medium ${jest ? "text-[#a1a1aa] line-through" : "text-[#18181b]"}`}>{s.title}</b>
                <span className="block text-xs text-[#71717a]">{s.sub}</span>
              </span>
              {jest ? (
                <Badge className="h-6 gap-1.5 bg-[#ecf5ee] px-[9px] py-0 text-[#2f5239]">
                  <i aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                  Zrobione
                </Badge>
              ) : s.href ? (
                <UiButton asChild variant="outline" size="sm" className={`${BTN_S} ${BTN_OBW}`}>
                  <Link href={s.href}>{s.cta}</Link>
                </UiButton>
              ) : (
                <UiButton
                  variant="outline"
                  size="sm"
                  className={`${BTN_S} ${BTN_OBW}`}
                  onClick={() => onOpen(s.k as "blok" | "nawyk" | "trening")}
                >
                  {s.cta}
                </UiButton>
              )}
            </li>
          );
        })}
      </ol>
    </RuchomaKarta>
  );
}
