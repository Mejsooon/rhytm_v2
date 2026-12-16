"use client";

// Karta „Kategorie” (CMSettingsCalendar): kolejność, ukrywanie, edycja nazwy i koloru, usuwanie i dodawanie w ostatnim wierszu.
import * as React from "react";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FERR, POLE, SportDialog } from "@/features/sport/sport-dialog";
import {
  createCategory,
  deleteCategory,
  moveCategory,
  setCategoryHidden,
} from "@/features/categories/actions";
import {
  CategoryDialog,
  type NewCategory,
} from "@/features/categories/category-dialog";
import { CATEGORY_COLORS } from "@/features/categories/colors";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { useTrackSave } from "./autosave";
import { BTN_S, RowError, Section } from "./section";

export type SettingsCategory = {
  id: string;
  name: string;
  color: string;
  position: number;
  is_system: boolean;
  hidden: boolean;
};

export function CategoriesCard({
  categories,
  blockCounts,
}: {
  categories: SettingsCategory[];
  // Liczba bloków kalendarza na kategorię (brak wpisu = 0)
  blockCounts: Record<string, number>;
}) {
  const [lista, setLista] = React.useState(categories);
  // Next 16 zachowuje stan trasy (Activity), więc po nowych danych z serwera stan lokalny trzeba zsynchronizować
  const [poprzednie, setPoprzednie] = React.useState(categories);
  if (poprzednie !== categories) {
    setPoprzednie(categories);
    setLista(categories);
  }

  const [blad, setBlad] = React.useState("");
  const [dialog, setDialog] = React.useState<
    | { typ: "edycja"; category: SettingsCategory }
    | { typ: "usun"; category: SettingsCategory }
    | null
  >(null);
  // Okno leży nad trasą, a Next chowa trasę razem ze stanem, więc przy wyjściu zamykamy je sami
  React.useLayoutEffect(() => () => setDialog(null), []);
  const [usuwa, setUsuwa] = React.useState(false);
  const [bladUsuwania, setBladUsuwania] = React.useState("");
  const [nowa, setNowa] = React.useState("");
  const [bladNowej, setBladNowej] = React.useState("");
  const [dodaje, setDodaje] = React.useState(false);
  const id = React.useId();
  const track = useTrackSave();

  // Zamiana z sąsiadem od razu na ekranie; przy błędzie wraca poprzednia kolejność
  async function przesun(id: string, dir: -1 | 1) {
    const przed = lista;
    const i = przed.findIndex((k) => k.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= przed.length) return;
    const po = [...przed];
    [po[i], po[j]] = [po[j], po[i]];
    setBlad("");
    setLista(po);
    let wynik;
    try {
      wynik = await track(moveCategory({ id, dir }));
    } catch {
      wynik = {
        ok: false as const,
        message: "Nie udało się zapisać. Spróbuj ponownie.",
      };
    }
    if (!wynik.ok) {
      setLista(przed);
      setBlad(wynik.message);
    }
  }

  // Ukrycie też od razu, z cofnięciem przy błędzie
  async function przelaczUkrycie(k: SettingsCategory) {
    const przed = lista;
    setBlad("");
    setLista(
      przed.map((x) => (x.id === k.id ? { ...x, hidden: !k.hidden } : x)),
    );
    let wynik;
    try {
      wynik = await track(setCategoryHidden({ id: k.id, hidden: !k.hidden }));
    } catch {
      wynik = {
        ok: false as const,
        message: "Nie udało się zapisać. Spróbuj ponownie.",
      };
    }
    if (!wynik.ok) {
      setLista(przed);
      setBlad(wynik.message);
    }
  }

  // Usuwanie nie jest optymistyczne: wiersz znika dopiero po potwierdzeniu przez serwer
  async function usun(k: SettingsCategory) {
    if (usuwa) return;
    setUsuwa(true);
    setBladUsuwania("");
    let wynik;
    try {
      wynik = await track(deleteCategory({ id: k.id }));
    } catch {
      wynik = {
        ok: false as const,
        message: "Nie udało się zapisać. Spróbuj ponownie.",
      };
    }
    setUsuwa(false);
    if (!wynik.ok) {
      setBladUsuwania(wynik.message);
      return;
    }
    setLista((l) => l.filter((x) => x.id !== k.id));
    setDialog(null);
  }

  // Kolor: pierwszy wolny z palety; zmieni go okno edycji po kliknięciu nazwy
  async function dodaj() {
    const name = nowa.trim();
    if (dodaje) return;
    if (!name) return setBladNowej("Wpisz nazwę kategorii.");
    if (lista.some((k) => k.name.trim().toLocaleLowerCase("pl") === name.toLocaleLowerCase("pl"))) return setBladNowej("Taka kategoria już jest.");
    const color = (CATEGORY_COLORS.find((c) => !lista.some((k) => k.color === c.hex)) ?? CATEGORY_COLORS[lista.length % CATEGORY_COLORS.length]).hex;
    setDodaje(true);
    const wynik = await track(createCategory({ name, color })).catch(() => ({ ok: false as const, message: "Nie udało się zapisać. Spróbuj ponownie." }));
    setDodaje(false);
    if (!wynik.ok) return setBladNowej(wynik.message);
    setNowa("");
    if (wynik.id) zapisano({ id: wynik.id, name, color });
  }

  function zapisano(zapisana: NewCategory) {
    setLista((l) =>
      l.some((k) => k.id === zapisana.id)
        ? l.map((k) =>
            k.id === zapisana.id
              ? { ...k, name: zapisana.name, color: zapisana.color }
              : k,
          )
        : [
            ...l,
            {
              ...zapisana,
              position: Math.max(0, ...l.map((k) => k.position)) + 1,
              is_system: false,
              hidden: false,
            },
          ],
    );
    setDialog(null);
  }

  return (
    <Section
      testId="karta-kategorie"
      nr="04"
      title="Kategorie"
      description="Kolor i kolejność kategorii w Kalendarzu. Ukryte nie znikają z istniejących bloków."
      meta={`${lista.filter((k) => !k.hidden).length} z ${lista.length} widoczne`}
    >
      <ul className="m-0 list-none p-0">
        {lista.map((k, i) => (
          <li key={k.id} aria-label={k.name} className="group flex min-h-14 items-center gap-4 border-t border-black/[.07] px-6 py-2">
            <i aria-hidden="true" className={cn("size-3 flex-none rounded-[3px]", k.hidden && "opacity-40")} style={{ background: k.color }} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              {k.is_system ? (
                <span className={cn("truncate text-sm leading-5 font-medium", k.hidden && "text-muted-foreground")}>{k.name}</span>
              ) : (
                <button
                  type="button"
                  title="Zmień nazwę i kolor"
                  onClick={() => setDialog({ typ: "edycja", category: k })}
                  className={cn(
                    "max-w-full cursor-pointer self-start truncate rounded-[4px] border-0 bg-transparent p-0 text-left text-sm leading-5 font-medium text-foreground outline-none hover:underline focus-visible:shadow-focus",
                    k.hidden && "text-muted-foreground",
                  )}
                >
                  {k.name}
                </button>
              )}
              <span className="truncate text-[12.5px] leading-[17px] text-muted-foreground tabular-nums">
                {[plPlural(blockCounts[k.id] ?? 0, "blok", "bloki", "bloków"), k.is_system && "systemowa", k.hidden && "ukryta"].filter(Boolean).join(" · ")}
              </span>
            </div>
            <div className="flex flex-none items-center gap-2">
              {!k.is_system && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Usuń kategorię: ${k.name}`}
                  className="text-muted-foreground opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-[#b42318]"
                  onClick={() => {
                    setBladUsuwania("");
                    setDialog({ typ: "usun", category: k });
                  }}
                >
                  <Trash2 aria-hidden="true" className="size-3.5" />
                </Button>
              )}
              <Button variant="ghost" size="icon-sm" aria-label={`${k.name}: w górę`} disabled={i === 0} onClick={() => void przesun(k.id, -1)}>
                <ArrowUp aria-hidden="true" className="size-3.5" />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={`${k.name}: w dół`} disabled={i === lista.length - 1} onClick={() => void przesun(k.id, 1)}>
                <ArrowDown aria-hidden="true" className="size-3.5" />
              </Button>
              <Button variant="outline" aria-label={`${k.hidden ? "Pokaż" : "Ukryj"}: ${k.name}`} className={cn(BTN_S, "w-[68px]")} onClick={() => void przelaczUkrycie(k)}>
                {k.hidden ? "Pokaż" : "Ukryj"}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <RowError>{blad}</RowError>
      <form
        className="flex items-start gap-2.5 rounded-b-[12px] border-t border-black/[.07] bg-[#fcfcfb] px-6 py-4"
        onSubmit={(e) => {
          e.preventDefault();
          void dodaj();
        }}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Input
            aria-label="Nowa kategoria"
            placeholder="Nowa kategoria, np. Studia"
            maxLength={30}
            value={nowa}
            aria-invalid={bladNowej !== "" || undefined}
            aria-describedby={bladNowej ? `${id}-nowa` : undefined}
            onChange={(e) => {
              setNowa(e.target.value);
              setBladNowej("");
            }}
            className={cn(POLE, "w-full font-sans")}
          />
          {bladNowej && (
            <p id={`${id}-nowa`} role="alert" className={FERR}>
              {bladNowej}
            </p>
          )}
        </div>
        <Button type="submit" variant="outline" disabled={dodaje} className="h-9 border-black/10 bg-white">
          <Plus aria-hidden="true" className="size-3.5" />
          Dodaj kategorię
        </Button>
      </form>

      {dialog?.typ === "edycja" && (
        <CategoryDialog
          // Nowy klucz przy zmianie kategorii, żeby formularz startował z jej wartościami
          key={dialog.category.id}
          category={dialog.category}
          usedColors={lista.map((k) => k.color)}
          onSaved={zapisano}
          onCancel={() => setDialog(null)}
        />
      )}
      {dialog?.typ === "usun" && (
        <SportDialog
          alert
          kk=":: Kalendarz · kategorie"
          title={`Usunąć kategorię „${dialog.category.name}”?`}
          description="Bloki zostaną bez kategorii."
          pending={usuwa}
          onClose={() => setDialog(null)}
          info={
            bladUsuwania && (
              <p role="alert" className={cn(FERR, "mr-auto")}>
                {bladUsuwania}
              </p>
            )
          }
          actions={
            <Button variant="destructive" className="bg-[#b42318] hover:bg-[#912018]" disabled={usuwa} onClick={() => void usun(dialog.category)}>
              Usuń
            </Button>
          }
        />
      )}
    </Section>
  );
}
