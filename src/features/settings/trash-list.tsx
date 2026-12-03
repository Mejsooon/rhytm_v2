"use client";

// Lista kosza (S2Trash): „Przywróć” od razu, „Usuń na zawsze” po potwierdzeniu.
// Telefon (MNTrash, <800 px): własny nagłówek z „Wstecz” i „Opróżnij”, podpis i jedna grupa wierszy.
import * as React from "react";
import { Layers } from "lucide-react";
import { toast } from "sonner";

import { Button, Card, ConfirmDialog } from "@/components/controls";
import { ModuleHeader } from "@/components/shell/module-header";
import {
  deletePageForever,
  deleteRowForever,
  emptyTrash,
  restorePage,
  restoreRow,
  type TrashData,
} from "@/features/pages/actions";
import { BLAD_ZAPISU, MODUL_JUZ_JEST } from "@/features/pages/messages";
import { rowsForm } from "@/features/pages/rows-label";
import { RZECZOWNIK } from "@/features/pages/table/mobile/m-row-detail";
import type { TemplateKey } from "@/features/pages/templates";
import { showLimit } from "@/features/plan/limits";
import { cn } from "@/lib/utils";

const DZIEN_MS = 24 * 60 * 60 * 1000;

// telefon: „Książka: Clean Architecture” i „Książki · usunięto wczoraj · zostało 29 dni”
type Pozycja = { id: string; nazwa: string; strona: boolean; opis: string; telefon: string; podpis: string };

export function TrashList({
  pages,
  rows,
  timeZone = "Europe/Warsaw",
  loadError = false,
}: TrashData & {
  timeZone?: string;
  // Odczyt kosza się nie udał — zamiast „Kosz jest pusty.” komunikat o błędzie
  loadError?: boolean;
}) {
  const [teraz] = React.useState(() => Date.now());
  // Pozycje przywrócone albo usunięte w tej wizycie (znikają od razu, przy błędzie wracają)
  const [zdjete, setZdjete] = React.useState<ReadonlySet<string>>(new Set());
  // Next 16 zachowuje stan trasy (Activity): po nowych danych z serwera ta sama pozycja może wrócić do kosza
  const [dla, setDla] = React.useState({ pages, rows });
  if (dla.pages !== pages || dla.rows !== rows) {
    setDla({ pages, rows });
    setZdjete(new Set());
  }
  const [usuwana, setUsuwana] = React.useState<Pozycja | null>(null);
  const [oproznij, setOproznij] = React.useState(false);

  // „usunięta 20.11 · zostało 26 dni” (N = 30 − pełne dni od usunięcia, minimum 0; „został 1 dzień”, „zostały 2 dni”)
  function kiedy(deletedAt: string, slowo: string): string {
    const data = new Date(deletedAt);
    const dzien = new Intl.DateTimeFormat("pl-PL", { day: "2-digit", month: "2-digit", timeZone }).format(data);
    const dni = Math.max(0, 30 - Math.floor((teraz - data.getTime()) / DZIEN_MS));
    return `${slowo} ${dzien} · ${{ one: "został", few: "zostały", many: "zostało" }[rowsForm(dni)]} ${dni} ${rowsForm(dni) === "one" ? "dzień" : "dni"}`;
  }
  const nazwaStrony = (t: string) => (t.trim() === "" ? "Bez tytułu" : t);

  // Telefon: „usunięto wczoraj · zostało 29 dni” albo „usunięto 9.11 · …” (dzień bez zera jak w MNTrash)
  function kiedyTelefon(deletedAt: string): string {
    const data = new Date(deletedAt);
    const dzienISO = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(t);
    const kiedy = dzienISO(data.getTime());
    const dzien =
      kiedy === dzienISO(teraz)
        ? "dziś"
        : kiedy === dzienISO(teraz - DZIEN_MS)
          ? "wczoraj"
          : new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "2-digit", timeZone }).format(data);
    const dni = Math.max(0, 30 - Math.floor((teraz - data.getTime()) / DZIEN_MS));
    return `usunięto ${dzien} · ${{ one: "został", few: "zostały", many: "zostało" }[rowsForm(dni)]} ${dni} ${rowsForm(dni) === "one" ? "dzień" : "dni"}`;
  }

  const pozycje: Pozycja[] = [
    ...pages.map((s) => ({
      id: s.id,
      nazwa: nazwaStrony(s.title),
      strona: true,
      kiedy: s.deletedAt,
      opis: `strona · ${kiedy(s.deletedAt, "usunięta")}`,
      telefon: `Strona: ${nazwaStrony(s.title)}`,
      podpis: `Strony · ${kiedyTelefon(s.deletedAt)}`,
    })),
    ...rows.map((w) => ({
      id: w.id,
      nazwa: w.title,
      strona: false,
      kiedy: w.deletedAt,
      opis: `wiersz w ${nazwaStrony(w.pageTitle)} · ${kiedy(w.deletedAt, "usunięty")}`,
      // MNTrash: wiersz Stron WWW to „Strona: …” (arkusz wiersza mówi „Strona WWW”)
      telefon: `${w.templateKey === "websites" ? "Strona" : (RZECZOWNIK[w.templateKey as TemplateKey] ?? "Wiersz")}: ${w.title}`,
      podpis: `${nazwaStrony(w.pageTitle)} · ${kiedyTelefon(w.deletedAt)}`,
    })),
  ]
    .sort((a, b) => b.kiedy.localeCompare(a.kiedy))
    .filter((p) => !zdjete.has(p.id));

  async function wykonaj(p: Pozycja, akcja: () => Promise<{ ok: boolean; message?: string }>, sukces: string) {
    setZdjete((z) => new Set(z).add(p.id));
    const wynik = await akcja().catch(() => null);
    if (wynik?.ok) {
      toast.success(sukces);
      return;
    }
    setZdjete((z) => new Set([...z].filter((id) => id !== p.id)));
    if (!showLimit(wynik)) toast.error(wynik?.message === MODUL_JUZ_JEST ? MODUL_JUZ_JEST : BLAD_ZAPISU);
  }

  // „Opróżnij” (telefon): jedna akcja serwera; po sukcesie lista pusta, przy błędzie zostaje stan z serwera
  async function oproznijKosz() {
    setOproznij(false);
    const wynik = await emptyTrash().catch(() => null);
    if (wynik?.ok) {
      setZdjete(new Set(pozycje.map((p) => p.id)));
      toast.success("Kosz opróżniony.");
      return;
    }
    toast.error(BLAD_ZAPISU);
  }

  const naglowekTelefonu = (
    <ModuleHeader
      title="Kosz"
      phoneOnly
      phoneBack={{ href: "/wiecej", label: "Wstecz" }}
      phoneCenterTitle
      phoneActions={
        !loadError && pozycje.length > 0 ? (
          <Button variant="ghost" className="text-destructive-foreground" onClick={() => setOproznij(true)}>
            Opróżnij
          </Button>
        ) : undefined
      }
    />
  );

  if (loadError) {
    return (
      <>
        {naglowekTelefonu}
        <p role="alert" className="m-0 text-[13px] text-destructive-foreground max-[799px]:px-4">
          Nie udało się wczytać kosza.
        </p>
      </>
    );
  }

  return (
    <>
    {naglowekTelefonu}
    <p className="m-0 px-4 text-[13px] text-muted-foreground min-[800px]:hidden">
      Elementy z kosza usuwamy na stałe po 30 dniach.
    </p>
    {/* Telefon: jedna grupa wierszy MNTrash (.mn-grp / .mn-r) */}
    {pozycje.length > 0 && (
      <div className="mx-4 overflow-hidden rounded-2xl border border-black/[.08] bg-white min-[800px]:hidden">
        {pozycje.map((p) => (
          <div
            key={p.id}
            role="group"
            aria-label={p.telefon}
            className="flex min-h-14 items-center gap-3 border-b border-black/[.06] px-3.5 py-2.5 last:border-b-0"
          >
            <span
              aria-hidden="true"
              className="grid size-[30px] flex-none place-items-center rounded-[9px] bg-[#f4f4f5] text-xs font-bold text-[#3f3f46]"
            >
              {p.telefon.charAt(0)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-px">
              <b className="truncate text-[15px] font-medium">{p.telefon}</b>
              <span className="truncate text-[13px] text-muted-foreground tabular-nums">{p.podpis}</span>
            </span>
            <Button
              onClick={() =>
                void wykonaj(
                  p,
                  () => (p.strona ? restorePage(p.id, true) : restoreRow(p.id)),
                  `Przywrócono „${p.nazwa}”.`,
                )
              }
            >
              Przywróć
            </Button>
          </div>
        ))}
      </div>
    )}
    <Card className={cn("p-0", pozycje.length > 0 ? "max-[799px]:hidden" : "max-[799px]:mx-4")}>
      {pozycje.length === 0 ? (
        <p className="m-0 px-4 py-4 text-muted-foreground">Kosz jest pusty.</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {pozycje.map((p) => (
            <li
              key={p.id}
              aria-label={p.nazwa}
              className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-3.5 first:border-t-0"
            >
              <span className="flex size-8 flex-none items-center justify-center rounded-lg bg-black/[.05] text-muted-foreground">
                <Layers aria-hidden="true" className="size-4" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{p.nazwa}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{p.opis}</span>
              </span>
              <Button
                size="sm"
                onClick={() =>
                  void wykonaj(
                    p,
                    () => (p.strona ? restorePage(p.id, true) : restoreRow(p.id)),
                    `Przywrócono „${p.nazwa}”.`,
                  )
                }
              >
                Przywróć
              </Button>
              <Button size="sm" variant="destructive-outline" onClick={() => setUsuwana(p)}>
                Usuń na zawsze
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={usuwana !== null}
        onOpenChange={(o) => !o && setUsuwana(null)}
        title={`Usunąć na zawsze „${usuwana?.nazwa}”?`}
        description={
          usuwana?.strona
            ? "Strona zniknie razem ze wszystkimi wierszami. Tego nie da się cofnąć."
            : "Wiersz zniknie na stałe. Tego nie da się cofnąć."
        }
        confirmLabel="Usuń na zawsze"
        onConfirm={() => {
          const p = usuwana;
          if (!p) return;
          setUsuwana(null);
          void wykonaj(
            p,
            () => (p.strona ? deletePageForever(p.id) : deleteRowForever(p.id)),
            `Usunięto na zawsze „${p.nazwa}”.`,
          );
        }}
      />
      <ConfirmDialog
        open={oproznij}
        onOpenChange={setOproznij}
        title="Opróżnić kosz?"
        description={`Wszystko z kosza (${pozycje.length}) zniknie na stałe. Tego nie da się cofnąć.`}
        confirmLabel="Opróżnij"
        onConfirm={() => void oproznijKosz()}
      />
    </Card>
    </>
  );
}
