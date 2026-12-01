"use client";

// „Pierwsze kroki” na Dziś wg S2EmptyToday: 6 kroków, każdy zalicza się z danych albo ręcznie.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronRight } from "lucide-react";
import { toast } from "sonner";

import { Button, Card } from "@/components/controls";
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
  const ile = KROKI.filter((s) => zrobione(s.k)).length;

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
      <div role="status" className="flex max-w-[990px] items-center justify-between gap-3 rounded-lg border border-border px-4 py-2.5">
        <span className="text-muted-foreground">Lista „Pierwsze kroki” jest ukryta. Wrócisz do niej z menu Pomoc i opinie.</span>
        <Button size="sm" onClick={() => ukryj(false)}>
          Pokaż
        </Button>
      </div>
    );
  }
  if (ile === KROKI.length) return null;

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

  const zostalo = KROKI.length - ile;
  const notatka = `Jeszcze ${zostalo} ${zostalo === 1 ? "krok" : zostalo < 5 ? "kroki" : "kroków"} i „Dziś” pokaże Twój tydzień.`;

  return (
    <section aria-labelledby="pierwsze-kroki" className="max-w-[990px]">
      <Card className="grid grid-cols-[280px_minmax(0,1fr)] overflow-hidden max-[900px]:grid-cols-1">
        <div className="flex flex-col items-center gap-3 border-r border-black/[.07] px-5 py-5 max-[900px]:border-r-0 max-[900px]:border-b">
          <div className="flex flex-col gap-0.5 self-stretch">
            <span className="flex items-center gap-2">
              <h2 id="pierwsze-kroki" className="m-0 text-[15px] font-semibold">
                Pierwsze kroki
              </h2>
              <span className="inline-flex h-5 items-center rounded-md bg-lime px-1.5 text-xs font-medium text-lime-foreground">nowe konto</span>
            </span>
            <span className="text-xs text-muted-foreground">Zajmie to około 5 minut</span>
          </div>
          <div className="relative size-[176px]">
            <svg
              width="176"
              height="176"
              viewBox="0 0 176 176"
              role="progressbar"
              aria-label="Postęp pierwszych kroków"
              aria-valuemin={0}
              aria-valuemax={KROKI.length}
              aria-valuenow={ile}
            >
              <circle cx="88" cy="88" r="74" fill="none" stroke="#f4f4f5" strokeWidth="12" />
              <circle cx="88" cy="88" r="74" fill="none" stroke="#3f7350" strokeWidth="12" strokeLinecap="round" pathLength="100" strokeDasharray={`${((ile / KROKI.length) * 100).toFixed(1)} 100`} transform="rotate(-90 88 88)" />
            </svg>
            <div aria-hidden="true" className="absolute inset-0 flex items-baseline justify-center gap-1 pt-[68px]">
              <b className="text-[44px] leading-[44px] font-semibold tracking-[-0.04em] tabular-nums">{ile}</b>
              <i className="text-lg text-muted-foreground not-italic">{`/ ${KROKI.length}`}</i>
            </div>
          </div>
          <p className="m-0 text-center text-[13px] leading-[1.45] text-muted-foreground">
            <span className="sr-only">{`${ile} z ${KROKI.length} zrobione. `}</span>
            {notatka}
          </p>
          <Button variant="secondary" size="sm" onClick={() => ukryj(true)}>
            Ukryj listę
          </Button>
        </div>
        <ul className="m-0 list-none p-0">
          {KROKI.map((s) => {
            const jest = zrobione(s.k);
            return (
              <li key={s.k} className="flex items-center gap-3 border-t border-black/[.06] px-4 py-3 first:border-t-0">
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
                  className={`grid size-5 flex-none cursor-pointer place-items-center rounded-md border p-0 outline-none focus-visible:shadow-focus ${jest ? "border-brand bg-brand text-white" : "border-field-border bg-white"}`}
                >
                  {jest && <Check size={12} aria-hidden="true" />}
                </button>
                <span aria-hidden="true" className={`grid size-7 flex-none place-items-center rounded-md text-[11px] font-semibold ${s.ton}`}>
                  {s.ini}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block font-medium ${jest ? "text-[#a1a1aa] line-through" : ""}`}>{s.title}</span>
                  <span className="block text-xs text-muted-foreground">{s.sub}</span>
                </span>
                {jest ? (
                  <span className="inline-flex h-5 items-center rounded-md bg-[#e3ede5] px-1.5 text-xs font-medium text-brand-foreground">Zrobione</span>
                ) : s.href ? (
                  <Button size="sm" variant="secondary" asChild>
                    <Link href={s.href}>{s.cta}</Link>
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => onOpen(s.k as "blok" | "nawyk" | "trening")}>
                    {s.cta}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}
