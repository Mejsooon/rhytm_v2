"use client";

// „Pierwsze kroki” na Dziś: web wg CMEmptyToday (5 kroków, bez „Dodaj moduł”), telefon wg MNEmptyToday (6 kroków).
// Każdy krok zalicza się z danych albo ręcznie. Web na shadcn (Card, Badge, Progress, Checkbox, Button);
// telefon (compact) bez zmian, na kontrolkach z @/components/controls.
import { useState } from "react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, Info } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/controls";
import { Badge } from "@/components/ui/badge";
import { Button as UiButton } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { rowsForm } from "@/features/pages/rows-label";
import type { ActionResult } from "@/lib/action-result";
import { setFirstStep, setFirstStepsHidden } from "./actions";
import type { FirstStepKey } from "./first-steps-model";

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
  compact = false,
}: {
  done: Record<FirstStepKey, boolean>;
  onOpen: (krok: "blok" | "nawyk" | "trening") => void;
  // Telefon (MNEmptyToday): jedna kolumna, pasek postępu i wiersze ze strzałką
  compact?: boolean;
}) {
  const router = useRouter();
  // Ręczne kliknięcia widać od razu; po odświeżeniu przychodzą już z serwera
  const [reczne, setReczne] = useState<Partial<Record<FirstStepKey, boolean>>>({});
  const [ukryta, setUkryta] = useState(false);
  const zrobione = (k: FirstStepKey) => reczne[k] ?? done[k];
  // Web bez kroku „Dodaj moduł” (spec „Dziś v3”), telefon bez zmian
  const kroki = compact ? KROKI : KROKI.filter((s) => s.k !== "strona");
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

  if (ukryta && !compact) {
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
  if (ukryta) {
    return (
      <div role="status" className="flex max-w-[990px] items-center justify-between gap-3 rounded-lg border border-border px-4 py-2.5">
        <span className="text-muted-foreground">Lista „Pierwsze kroki” jest ukryta. Wrócisz do niej z menu Pomoc i opinie.</span>
        <Button size="sm" onClick={() => ukryj(false)}>
          Pokaż
        </Button>
      </div>
    );
  }
  if (ile === kroki.length) return null;

  if (compact) {
    return (
      <section aria-labelledby="pierwsze-kroki-m" className="flex flex-col gap-2.5 rounded-2xl border border-black/[.08] bg-brand-soft p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id="pierwsze-kroki-m" className="m-0 text-[17px] font-semibold tracking-[-0.01em]">
            Pierwsze kroki
          </h2>
          <button type="button" onClick={() => ukryj(true)} className="cursor-pointer border-0 bg-transparent p-0 text-sm font-medium text-brand">
            Ukryj
          </button>
        </div>
        <p className="m-0 text-[13px] text-muted-foreground">{`${ile} z ${KROKI.length} zrobione · ok. 4 minuty`}</p>
        <div role="progressbar" aria-label="Postęp pierwszych kroków" aria-valuemin={0} aria-valuemax={KROKI.length} aria-valuenow={ile} className="h-1.5 overflow-hidden rounded-full bg-white">
          <span className="block h-full rounded-full bg-data" style={{ width: `${Math.round((ile / KROKI.length) * 100)}%` }} />
        </div>
        <ul className="m-0 flex list-none flex-col overflow-hidden rounded-[14px] border border-black/[.06] bg-white p-0">
          {KROKI.map((s) => {
            const jest = zrobione(s.k);
            const tresc = (
              <>
                <span aria-hidden="true" className={`grid size-9 flex-none place-items-center rounded-[10px] text-xs font-bold ${s.ton}`}>
                  {s.ini}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-[15px] font-medium ${jest ? "text-[#a1a1aa] line-through" : ""}`}>{s.title}</span>
                  <span className="block truncate text-[13px] text-muted-foreground">{s.sub}</span>
                </span>
                <ChevronRight size={18} aria-hidden="true" className="flex-none text-[#a1a1aa]" />
              </>
            );
            const klasy = "flex min-h-14 min-w-0 flex-1 items-center gap-3 border-0 bg-white py-2 pr-3 text-left text-foreground no-underline";
            return (
              <li key={s.k} className="flex items-center border-b border-black/[.06] pl-3.5 last:border-b-0">
                <button
                  type="button"
                  aria-pressed={jest}
                  aria-label={`${jest ? "Odznacz" : "Oznacz jako zrobione"}: ${s.title}`}
                  onClick={() => {
                    setReczne((r) => ({ ...r, [s.k]: !jest }));
                    void zapisz(
                      () => setFirstStep(s.k, !jest),
                      () => setReczne((r) => ({ ...r, [s.k]: jest })),
                    );
                  }}
                  className={`mr-3 grid size-6 flex-none cursor-pointer place-items-center rounded-full border-[1.5px] p-0 ${jest ? "border-brand bg-brand text-white" : "border-field-border bg-white"}`}
                >
                  {jest && <Check size={13} aria-hidden="true" />}
                </button>
                {s.href ? (
                  <Link href={s.href} className={klasy}>
                    {tresc}
                  </Link>
                ) : (
                  <button type="button" onClick={() => onOpen(s.k as "blok" | "nawyk" | "trening")} className={`${klasy} cursor-pointer`}>
                    {tresc}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  const zostalo = kroki.length - ile;
  const forma = rowsForm(zostalo);
  const notatka = `Jeszcze ${zostalo} ${forma === "one" ? "krok" : forma === "few" ? "kroki" : "kroków"} do pełnego ekranu „Dziś”.`;

  // .card z .ch, .trk i listą .steps (CMEmptyToday)
  return (
    <RuchomaKarta
      role="region"
      aria-labelledby="pierwsze-kroki"
      className="gap-0 rounded-[14px] border-[#ececef] bg-white py-0 shadow-[0_1px_2px_rgba(16,24,40,.04)]"
      data-wejscie="" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.06 }}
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
