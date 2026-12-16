"use client";

// Lista kosza (S2Trash): „Przywróć” od razu (książka i kurs z „Cofnij”), „Usuń na zawsze” po potwierdzeniu.
import * as React from "react";
import { Layers } from "lucide-react";
import { toast } from "sonner";

import { Button, Card, ConfirmDialog } from "@/components/controls";
import { deleteProductForever, restoreProduct } from "@/features/food/product-actions";
import { deleteRecipeForever, restoreRecipe } from "@/features/food/recipe-actions";
import { deleteBook, deleteBookForever, restoreBook } from "@/features/learn/book-actions";
import { changeCourse, deleteCourseForever, restoreCourse } from "@/features/learn/course-actions";
import {
  deletePageForever,
  deleteRowForever,
  restorePage,
  restoreRow,
  type TrashData,
} from "@/features/pages/actions";
import { BLAD_ZAPISU, MODUL_JUZ_JEST } from "@/features/pages/messages";
import { restoreDatabase, deleteDatabaseForever } from "@/features/pages/doc-actions";
import { rowsForm, rowsLabel } from "@/features/pages/rows-label";
import { showLimit } from "@/features/plan/limits";
import { plPlural } from "@/features/sport/model";
import { deleteProjectForever, restoreProject } from "@/features/projects/project-actions";
import { deleteTaskForever, restoreTask } from "@/features/projects/task-actions";
import { deleteBookingForever, deletePointForever, deleteTripForever, restoreBooking, restorePoint, restoreTrip } from "@/features/travel/actions";

const DZIEN_MS = 24 * 60 * 60 * 1000;

type Wynik = { ok: boolean; message?: string };
type Rodzaj = "page" | "database" | "row" | "book" | "course" | "project" | "task" | "trip" | "point" | "booking" | "recipe" | "product";
type Pozycja = { id: string; nazwa: string; rodzaj: Rodzaj; opis: string };

// cofnij: ponowne usunięcie zaraz po przywróceniu (30 dni liczy się wtedy od nowa)
const AKCJE: Record<
  Rodzaj,
  { przywroc: (id: string) => Promise<Wynik>; cofnij?: (id: string) => Promise<Wynik>; usun: (id: string) => Promise<Wynik>; skutek: string }
> = {
  page: { przywroc: (id) => restorePage(id, true), usun: deletePageForever, skutek: "Strona zniknie na stałe razem z podstronami, bazami danych i ich wierszami." },
  database: { przywroc: restoreDatabase, usun: deleteDatabaseForever, skutek: "Baza danych zniknie na stałe razem ze wszystkimi wierszami i ich treścią." },
  row: { przywroc: (id) => restoreRow(id), usun: deleteRowForever, skutek: "Wiersz zniknie na stałe razem z podwierszami i treścią." },
  book: { przywroc: restoreBook, cofnij: deleteBook, usun: deleteBookForever, skutek: "Książka zniknie na stałe." },
  course: {
    przywroc: restoreCourse,
    cofnij: (id) => changeCourse(id, { kind: "delete" }),
    usun: deleteCourseForever,
    skutek: "Kurs zniknie razem z lekcjami i terminami, a czas nauki zostanie.",
  },
  project: {
    przywroc: restoreProject,
    usun: deleteProjectForever,
    skutek: "Projekt zniknie razem z kamieniami, zadaniami i dziennikiem, a jego bloki zostaną w Kalendarzu.",
  },
  task: { przywroc: restoreTask, usun: deleteTaskForever, skutek: "Zadanie zniknie z projektu na stałe." },
  trip: {
    przywroc: restoreTrip,
    usun: deleteTripForever,
    skutek: "Wyjazd zniknie razem z planem dni, rezerwacjami i listą do spakowania. Zapłaty, które zostały w Pieniądzach, zostaną.",
  },
  point: { przywroc: restorePoint, usun: deletePointForever, skutek: "Punkt zniknie z planu wyjazdu na stałe." },
  booking: { przywroc: restoreBooking, usun: deleteBookingForever, skutek: "Rezerwacja zniknie z wyjazdu na stałe, razem z kodem." },
  recipe: { przywroc: restoreRecipe, usun: deleteRecipeForever, skutek: "Przepis zniknie na stałe, a zjedzone posiłki zostaną." },
  product: { przywroc: restoreProduct, usun: deleteProductForever, skutek: "Produkt zniknie na stałe, a zjedzone posiłki zostaną." },
};

export function TrashList({
  pages,
  databases,
  rows,
  learn,
  projects,
  travel,
  food,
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
  const [dla, setDla] = React.useState({ pages, databases, rows, learn, projects, travel, food });
  if (dla.pages !== pages || dla.databases !== databases || dla.rows !== rows || dla.learn !== learn || dla.projects !== projects || dla.travel !== travel || dla.food !== food) {
    setDla({ pages, databases, rows, learn, projects, travel, food });
    setZdjete(new Set());
  }
  const [usuwana, setUsuwana] = React.useState<Pozycja | null>(null);

  // „usunięta 20.11 · zostało 26 dni” (N = 30 − pełne dni od usunięcia, minimum 0)
  function kiedy(deletedAt: string, slowo: string): string {
    const data = new Date(deletedAt);
    const dzien = new Intl.DateTimeFormat("pl-PL", { day: "2-digit", month: "2-digit", timeZone }).format(data);
    const dni = Math.max(0, 30 - Math.floor((teraz - data.getTime()) / DZIEN_MS));
    return `${slowo} ${dzien} · zostało ${dni} ${rowsForm(dni) === "one" ? "dzień" : "dni"}`;
  }
  const nazwaStrony = (t: string) => (t.trim() === "" ? "Nowa strona" : t);

  const pozycje = [
    ...pages.map((s) => ({
      id: s.id,
      nazwa: nazwaStrony(s.title),
      rodzaj: "page" as const,
      kiedy: s.deletedAt,
      opis: `strona${s.subpages ? ` · ${plPlural(s.subpages, "podstrona", "podstrony", "podstron")}` : ""} · ${kiedy(s.deletedAt, "usunięta")}`,
    })),
    ...databases.map((b) => ({
      id: b.id,
      nazwa: b.title.trim() || "Baza danych",
      rodzaj: "database" as const,
      kiedy: b.deletedAt,
      opis: `baza danych · strona ${nazwaStrony(b.pageTitle)} · ${rowsLabel(b.rows)} · ${kiedy(b.deletedAt, "usunięta")}`,
    })),
    ...rows.map((w) => ({
      id: w.id,
      nazwa: w.title,
      rodzaj: "row" as const,
      kiedy: w.deletedAt,
      opis: `wiersz w ${nazwaStrony(w.pageTitle)}${w.children ? ` · ${plPlural(w.children, "podwiersz", "podwiersze", "podwierszy")}` : ""} · ${kiedy(w.deletedAt, "usunięty")}`,
    })),
    ...learn.map((n) => ({
      id: n.id,
      nazwa: n.title,
      rodzaj: n.kind,
      kiedy: n.deletedAt,
      opis: `${n.detail} · ${kiedy(n.deletedAt, n.kind === "book" ? "usunięta" : "usunięty")}`,
    })),
    ...projects.map((p) => ({
      id: p.id,
      nazwa: p.title,
      rodzaj: p.kind,
      kiedy: p.deletedAt,
      opis: `${p.detail} · ${kiedy(p.deletedAt, p.kind === "project" ? "usunięty" : "usunięte")}`,
    })),
    ...travel.map((p) => ({
      id: p.id,
      nazwa: p.title,
      rodzaj: p.kind,
      kiedy: p.deletedAt,
      opis: `${p.detail} · ${kiedy(p.deletedAt, p.kind === "booking" ? "usunięta" : "usunięty")}`,
    })),
    ...food.map((p) => ({
      id: p.id,
      nazwa: p.title,
      rodzaj: p.kind,
      kiedy: p.deletedAt,
      opis: `${p.detail} · ${kiedy(p.deletedAt, "usunięty")}`,
    })),
  ]
    .sort((a, b) => b.kiedy.localeCompare(a.kiedy))
    .filter((p) => !zdjete.has(p.id));

  async function wykonaj(p: Pozycja, akcja: (id: string) => Promise<Wynik>, sukces: string, cofnij?: (id: string) => Promise<Wynik>) {
    setZdjete((z) => new Set(z).add(p.id));
    const wynik = await akcja(p.id).catch(() => null);
    if (wynik?.ok) {
      // Po „Cofnij” pozycja wraca ze świeżymi danymi z serwera
      const usunZnowu = async () => {
        const w = await cofnij?.(p.id).catch(() => null);
        if (!w?.ok) toast.error(w?.message ?? BLAD_ZAPISU);
      };
      toast.success(sukces, cofnij && { action: { label: "Cofnij", onClick: () => void usunZnowu() } });
      return;
    }
    setZdjete((z) => new Set([...z].filter((id) => id !== p.id)));
    // Powód z serwera, np. nadrzędny w Koszu albo zajęta nazwa
    const zPowodem = ["page", "database", "row", "trip", "point", "booking", "recipe", "product"].includes(p.rodzaj);
    if (!showLimit(wynik)) toast.error((zPowodem && wynik?.message) || BLAD_ZAPISU);
  }

  if (loadError) {
    return (
      <p role="alert" className="m-0 text-[13px] text-destructive-foreground">
        Nie udało się wczytać kosza.
      </p>
    );
  }

  return (
    <Card className="p-0">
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
                onClick={() => void wykonaj(p, AKCJE[p.rodzaj].przywroc, `Przywrócono „${p.nazwa}”.`, AKCJE[p.rodzaj].cofnij)}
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
        description={usuwana ? `${AKCJE[usuwana.rodzaj].skutek} Tego nie da się cofnąć.` : ""}
        confirmLabel="Usuń na zawsze"
        onConfirm={() => {
          const p = usuwana;
          if (!p) return;
          setUsuwana(null);
          void wykonaj(p, AKCJE[p.rodzaj].usun, `Usunięto na zawsze „${p.nazwa}”.`);
        }}
      />
    </Card>
  );
}
