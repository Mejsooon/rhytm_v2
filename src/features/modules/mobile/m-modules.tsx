"use client";

import * as React from "react";
import { List } from "lucide-react";
import { toast } from "sonner";

import { Button, Switch } from "@/components/controls";
import { ModuleHeader } from "@/components/shell/module-header";
import { addModule, reorderPages, setModuleHidden } from "@/features/pages/actions";
import { CATALOG } from "@/features/pages/catalog";
import type { PageSummary } from "@/features/pages/load-pages";
import { TEMPLATES } from "@/features/pages/templates";
import { showLimit } from "@/features/plan/limits";
import { cn } from "@/lib/utils";

// Ekran „Moduły” (MNModules.dc.html): włączone moduły z przełącznikiem (ukrywa bez limitu czasu) i uchwytem
// kolejności, pod „Do dodania” ukryte i brakujące rodzaje z katalogu z „Dodaj”. Hasła są stałe: bez przełącznika
// i bez uchwytu (strona systemowa). Kolejność: przeciąganie uchwytu na zdarzeniach wskaźnika albo strzałki
// góra/dół na uchwycie (WCAG 2.5.7). Od 800 px ta sama treść w wąskiej kolumnie.
const BLAD = "Nie udało się zapisać. Spróbuj ponownie.";
const GRUPA = "m-0 list-none overflow-hidden rounded-2xl border border-black/8 bg-white p-0";
const WIERSZ = "flex min-h-14 items-center gap-3 border-b border-black/6 bg-white px-3.5 py-2.5 last:border-b-0";
const KAFELEK = "grid size-[30px] flex-none place-items-center rounded-[9px] text-xs font-bold";
const ETYKIETA = "mx-1 -mb-2 text-[13px] font-semibold tracking-[.04em] text-[#6b6b73] uppercase";
// Kolory kafelków modułów z makiety (Projekty, Książki, Strony WWW)
const KOLOR: Record<string, string> = {
  projects: "bg-[#15803d] text-white",
  books: "bg-[#a16207] text-white",
  websites: "bg-[#0369a1] text-white",
};

export function MModules({ pages }: { pages: PageSummary[] }) {
  const widoczne = (lista: PageSummary[]) => lista.filter((p) => !p.hidden).map((p) => p.id);
  // Kolejność lokalnie (przeciąganie przestawia od razu); nowe dane z serwera ją resetują
  const [zrodlo, setZrodlo] = React.useState(pages);
  const [kolejnosc, setKolejnosc] = React.useState(() => widoczne(pages));
  if (pages !== zrodlo) {
    setZrodlo(pages);
    setKolejnosc(widoczne(pages));
  }
  // Jedna akcja naraz: równoległe dodanie tego samego rodzaju kończy się błędem zapisu
  const [zajete, setZajete] = React.useState(false);
  const [komunikat, setKomunikat] = React.useState("");
  const [fokus, setFokus] = React.useState<string | null>(null);
  const przeciaganie = React.useRef<{ id: string; y: number; h: number; start: string[]; ids: string[] } | null>(
    null,
  );

  // Przestawiony wiersz zmienia miejsce w DOM — fokus wraca na jego uchwyt
  React.useEffect(() => {
    if (fokus) document.querySelector<HTMLElement>(`[data-uchwyt="${fokus}"]`)?.focus();
  }, [fokus, kolejnosc]);

  const tytul = (p: PageSummary) => (p.title.trim() === "" ? "Bez tytułu" : p.title);
  const wlaczone = kolejnosc.map((id) => pages.find((p) => p.id === id)).filter((p) => p !== undefined);
  const doDodania = CATALOG.filter((m) => !pages.some((p) => p.templateKey === m.key && !p.hidden));

  function zapisz(ids: string[]) {
    setKolejnosc(ids);
    // Pełna lista: ukryte na końcu, żeby ich pozycje nie dublowały się z włączonymi
    const ukryte = pages.filter((p) => p.hidden).map((p) => p.id);
    void reorderPages([...ids, ...ukryte])
      .then((w) => {
        if (!w.ok) toast.error(w.message);
      })
      .catch(() => toast.error(BLAD));
  }

  function przesun(ids: string[], id: string, o: number): string[] {
    const i = ids.indexOf(id);
    const j = Math.max(0, Math.min(ids.length - 1, i + o));
    if (i === j) return ids;
    const nowe = ids.filter((x) => x !== id);
    nowe.splice(j, 0, id);
    return nowe;
  }

  async function ukryj(p: PageSummary) {
    setZajete(true);
    const wynik = await setModuleHidden(p.id, true).catch(() => null);
    setZajete(false);
    if (!wynik?.ok) toast.error(wynik?.message ?? BLAD);
  }

  async function dodaj(key: (typeof CATALOG)[number]["key"]) {
    setZajete(true);
    const wynik = await addModule(key).catch(() => null);
    setZajete(false);
    if (wynik?.ok) return;
    if (!showLimit(wynik)) toast.error(wynik?.message ?? BLAD);
  }

  return (
    <div className="flex flex-1 flex-col bg-[#fafafa]">
      <ModuleHeader
        title="Moduły"
        webParent="Więcej"
        phoneBack={{ href: "/wiecej", label: "Wstecz" }}
        phoneCenterTitle
      />
      <div data-kolumna className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 pt-3 pb-10">
        <p className="m-0 text-[13px] text-[#6b6b73]">
          Dziś, Kalendarz, Sport, Nawyki i sen oraz Subskrypcje są zawsze. Moduły włączasz i ustawiasz w kolejności.
        </p>

        <span id="moduly-wlaczone" className={ETYKIETA}>
          Włączone · przeciągnij, żeby zmienić kolejność
        </span>
        <ul aria-label="Włączone moduły" aria-describedby="moduly-wlaczone" className={GRUPA}>
          <li className={WIERSZ}>
            {/* Miejsce uchwytu: Hasła nie zmieniają kolejności */}
            <span aria-hidden="true" className="w-[18px] flex-none" />
            <span aria-hidden="true" className={cn(KAFELEK, "bg-[#18181b] text-white")}>
              H
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-px">
              <b className="truncate text-[15px] font-medium">Hasła</b>
              <span className="truncate text-[13px] text-[#6b6b73]">Sejf z szyfrowaniem w przeglądarce</span>
            </span>
          </li>
          {wlaczone.map((p) => {
            const nazwa = tytul(p);
            const opis = CATALOG.find((m) => m.key === p.templateKey)?.phoneDesc;
            return (
              <li key={p.id} className={WIERSZ}>
                <button
                  type="button"
                  data-uchwyt={p.id}
                  aria-label={`Zmień kolejność: ${nazwa}`}
                  aria-describedby="moduly-uchwyt"
                  className="-m-2.5 grid size-[38px] flex-none cursor-grab touch-none place-items-center rounded-md border-0 bg-transparent p-0 text-[#a1a1aa] outline-none focus-visible:shadow-focus active:cursor-grabbing"
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                    e.preventDefault();
                    const nowe = przesun(kolejnosc, p.id, e.key === "ArrowUp" ? -1 : 1);
                    if (nowe === kolejnosc) return;
                    setFokus(p.id);
                    setKomunikat(`${nazwa}: pozycja ${nowe.indexOf(p.id) + 1} z ${nowe.length}`);
                    zapisz(nowe);
                  }}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    const h = e.currentTarget.closest("li")?.getBoundingClientRect().height || 56;
                    przeciaganie.current = { id: p.id, y: e.clientY, h, start: kolejnosc, ids: kolejnosc };
                  }}
                  onPointerMove={(e) => {
                    const d = przeciaganie.current;
                    if (!d) return;
                    const krok = Math.round((e.clientY - d.y) / d.h);
                    if (krok === 0) return;
                    const nowe = przesun(d.ids, d.id, krok);
                    d.y += (nowe.indexOf(d.id) - d.ids.indexOf(d.id)) * d.h;
                    d.ids = nowe;
                    setKolejnosc(nowe);
                  }}
                  onPointerUp={() => {
                    const d = przeciaganie.current;
                    przeciaganie.current = null;
                    if (d && d.ids.join() !== d.start.join()) zapisz(d.ids);
                  }}
                  onPointerCancel={() => {
                    const d = przeciaganie.current;
                    przeciaganie.current = null;
                    if (d) setKolejnosc(d.start);
                  }}
                >
                  <List size={18} aria-hidden="true" />
                </button>
                <span aria-hidden="true" className={cn(KAFELEK, KOLOR[p.templateKey ?? ""] ?? "bg-[#52525b] text-white")}>
                  {nazwa.slice(0, 1).toUpperCase()}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-px">
                  <b className="truncate text-[15px] font-medium">{nazwa}</b>
                  {opis && <span className="truncate text-[13px] text-[#6b6b73]">{opis}</span>}
                </span>
                <Switch checked ariaLabel={nazwa} disabled={zajete} onChange={() => void ukryj(p)} />
              </li>
            );
          })}
        </ul>
        <span id="moduly-uchwyt" className="sr-only">
          Przeciągnij albo użyj strzałek w górę i w dół.
        </span>
        <span aria-live="polite" className="sr-only">
          {komunikat}
        </span>

        {doDodania.length > 0 && (
          <>
            <span className={ETYKIETA}>Do dodania</span>
            <ul aria-label="Do dodania" className={GRUPA}>
              {doDodania.map((m) => (
                <li key={m.key} className={WIERSZ}>
                  <span aria-hidden="true" className={cn(KAFELEK, KOLOR[m.key])}>
                    {TEMPLATES[m.key].name.slice(0, 1)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-px">
                    <b className="truncate text-[15px] font-medium">{TEMPLATES[m.key].name}</b>
                    <span className="truncate text-[13px] text-[#6b6b73]">{m.phoneDesc}</span>
                  </span>
                  <Button
                    variant="primary"
                    size="sm"
                    aria-label={`Dodaj: ${TEMPLATES[m.key].name}`}
                    disabled={zajete}
                    onClick={() => void dodaj(m.key)}
                  >
                    Dodaj
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
