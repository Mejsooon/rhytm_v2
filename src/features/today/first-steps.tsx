"use client";

// „Pierwsze kroki” na Dziś: web wg CMEmptyToday (5 kroków, bez „Dodaj moduł”), telefon wg MNEmptyToday (6 kroków).
// Każdy krok zalicza się z danych albo ręcznie.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, Info } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/controls";
import { rowsForm } from "@/features/pages/rows-label";
import type { ActionResult } from "@/lib/action-result";
import { setFirstStep, setFirstStepsHidden } from "./actions";
import type { FirstStepKey } from "./first-steps-model";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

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
        <Button className="h-[30px] rounded-[8px] px-2.5 text-[13px]" onClick={() => ukryj(false)}>
          Pokaż
        </Button>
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
    <section
      aria-labelledby="pierwsze-kroki"
      className="rounded-[14px] border border-[#ececef] bg-white shadow-[0_1px_2px_rgba(16,24,40,.04)] motion-safe:animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]"
      style={{ animationDelay: "60ms" }}
    >
      <div className="flex items-center justify-between gap-2 px-[18px] pt-4 pb-1">
        <h2 className="m-0 flex items-center text-[15px] leading-5 font-semibold">
          <span id="pierwsze-kroki">Pierwsze kroki</span>
          <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-[6px] bg-[#f4f4f5] px-1.5 text-xs font-medium whitespace-nowrap text-[#52525b] tabular-nums">
            {`${ile} z ${kroki.length}`}
          </span>
        </h2>
        <div className="flex items-center gap-2">
          <span className="text-xs text-[#52525b]">ok. 5 minut</span>
          <Button variant="ghost" className="h-[30px] rounded-[8px] px-2.5 text-[13px]" onClick={() => ukryj(true)}>
            Ukryj
          </Button>
        </div>
      </div>
      <div className="px-[18px] pt-1.5 pb-1">
        <div
          role="progressbar"
          aria-label="Postęp pierwszych kroków"
          aria-valuemin={0}
          aria-valuemax={kroki.length}
          aria-valuenow={ile}
          className="h-1.5 overflow-hidden rounded-full bg-[#eef3ef]"
        >
          <i className="block h-full rounded-full bg-[#3f7350] transition-[width] duration-600" style={{ width: `${(ile / kroki.length) * 100}%` }} />
        </div>
        <p className="m-0 mt-1.5 text-xs text-[#52525b]">{notatka}</p>
      </div>
      <ol className="m-0 mt-2 list-none px-2.5 pt-0 pb-2.5">
        {kroki.map((s) => {
          const jest = zrobione(s.k);
          return (
            <li key={s.k} className="flex items-center gap-3 border-t border-[#f4f4f5] px-2 py-2.5">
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
                className={`grid size-5 flex-none cursor-pointer place-items-center rounded-[6px] border-[1.5px] p-0 outline-none focus-visible:shadow-focus ${jest ? "border-[#3f7350] bg-[#3f7350] text-white" : "border-[#c4c4cc] bg-white text-transparent"}`}
              >
                <Check size={12} strokeWidth={3} aria-hidden="true" />
              </button>
              <span className="min-w-0 flex-1">
                <b className={`block font-medium ${jest ? "text-[#a1a1aa] line-through" : "text-[#18181b]"}`}>{s.title}</b>
                <span className="block text-xs text-[#71717a]">{s.sub}</span>
              </span>
              {jest ? (
                <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-[#ecf5ee] px-[9px] text-xs font-medium whitespace-nowrap text-[#2f5239]">
                  <i aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                  Zrobione
                </span>
              ) : s.href ? (
                <Button asChild className="h-[30px] rounded-[8px] px-2.5 text-[13px]">
                  <Link href={s.href}>{s.cta}</Link>
                </Button>
              ) : (
                <Button className="h-[30px] rounded-[8px] px-2.5 text-[13px]" onClick={() => onOpen(s.k as "blok" | "nawyk" | "trening")}>
                  {s.cta}
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
