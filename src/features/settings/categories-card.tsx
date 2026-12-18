"use client";

// The categories card: order, hiding, editing the name and color, deleting, and adding in the last row.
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
  // Calendar blocks per category (no entry = 0)
  blockCounts: Record<string, number>;
}) {
  const [list, setList] = React.useState(categories);
  // Next 16 keeps the route state (Activity), so the local state must follow new data from the server
  const [previousCategories, setPreviousCategories] = React.useState(categories);
  if (previousCategories !== categories) {
    setPreviousCategories(categories);
    setList(categories);
  }

  const [error, setError] = React.useState("");
  const [dialog, setDialog] = React.useState<
    | { kind: "edycja"; category: SettingsCategory }
    | { kind: "usun"; category: SettingsCategory }
    | null
  >(null);
  // The dialog lies above the route, and Next hides the route with its state, so it is closed here when the screen is
  // left
  React.useLayoutEffect(() => () => setDialog(null), []);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState("");
  const [newName, setNewName] = React.useState("");
  const [newError, setNewError] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const id = React.useId();
  const track = useTrackSave();

  // Swapping with the neighbor shows at once; on an error the previous order comes back
  async function move(id: string, dir: -1 | 1) {
    const beforeUnload = list;
    const i = beforeUnload.findIndex((k) => k.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= beforeUnload.length) return;
    const after = [...beforeUnload];
    [after[i], after[j]] = [after[j], after[i]];
    setError("");
    setList(after);
    let result;
    try {
      result = await track(moveCategory({ id, dir }));
    } catch {
      result = {
        ok: false as const,
        message: "Nie udało się zapisać. Spróbuj ponownie.",
      };
    }
    if (!result.ok) {
      setList(beforeUnload);
      setError(result.message);
    }
  }

  // Hiding also shows at once, reverted on an error
  async function toggleHidden(k: SettingsCategory) {
    const beforeUnload = list;
    setError("");
    setList(
      beforeUnload.map((x) => (x.id === k.id ? { ...x, hidden: !k.hidden } : x)),
    );
    let result;
    try {
      result = await track(setCategoryHidden({ id: k.id, hidden: !k.hidden }));
    } catch {
      result = {
        ok: false as const,
        message: "Nie udało się zapisać. Spróbuj ponownie.",
      };
    }
    if (!result.ok) {
      setList(beforeUnload);
      setError(result.message);
    }
  }

  // Deleting is not optimistic: the row disappears only after the server confirms
  async function remove(k: SettingsCategory) {
    if (deleting) return;
    setDeleting(true);
    setDeleteError("");
    let result;
    try {
      result = await track(deleteCategory({ id: k.id }));
    } catch {
      result = {
        ok: false as const,
        message: "Nie udało się zapisać. Spróbuj ponownie.",
      };
    }
    setDeleting(false);
    if (!result.ok) {
      setDeleteError(result.message);
      return;
    }
    setList((l) => l.filter((x) => x.id !== k.id));
    setDialog(null);
  }

  // The color is the first free one from the palette; the edit dialog changes it after a click on the name
  async function add() {
    const name = newName.trim();
    if (adding) return;
    if (!name) return setNewError("Wpisz nazwę kategorii.");
    if (list.some((k) => k.name.trim().toLocaleLowerCase("pl") === name.toLocaleLowerCase("pl"))) return setNewError("Taka kategoria już jest.");
    const color = (CATEGORY_COLORS.find((c) => !list.some((k) => k.color === c.hex)) ?? CATEGORY_COLORS[list.length % CATEGORY_COLORS.length]).hex;
    setAdding(true);
    const result = await track(createCategory({ name, color })).catch(() => ({ ok: false as const, message: "Nie udało się zapisać. Spróbuj ponownie." }));
    setAdding(false);
    if (!result.ok) return setNewError(result.message);
    setNewName("");
    if (result.id) handleSaved({ id: result.id, name, color });
  }

  function handleSaved(saved: NewCategory) {
    setList((l) =>
      l.some((k) => k.id === saved.id)
        ? l.map((k) =>
            k.id === saved.id
              ? { ...k, name: saved.name, color: saved.color }
              : k,
          )
        : [
            ...l,
            {
              ...saved,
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
      testId="categories-card"
      nr="04"
      title="Kategorie"
      description="Kolor i kolejność kategorii w Kalendarzu. Ukryte nie znikają z istniejących bloków."
      meta={`${list.filter((k) => !k.hidden).length} z ${list.length} widoczne`}
    >
      <ul className="m-0 list-none p-0">
        {list.map((k, i) => (
          <li key={k.id} aria-label={k.name} className="group flex min-h-14 items-center gap-4 border-t border-black/[.07] px-6 py-2">
            <i aria-hidden="true" className={cn("size-3 flex-none rounded-[3px]", k.hidden && "opacity-40")} style={{ background: k.color }} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              {k.is_system ? (
                <span className={cn("truncate text-sm leading-5 font-medium", k.hidden && "text-muted-foreground")}>{k.name}</span>
              ) : (
                <button
                  type="button"
                  title="Zmień nazwę i kolor"
                  onClick={() => setDialog({ kind: "edycja", category: k })}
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
                    setDeleteError("");
                    setDialog({ kind: "usun", category: k });
                  }}
                >
                  <Trash2 aria-hidden="true" className="size-3.5" />
                </Button>
              )}
              <Button variant="ghost" size="icon-sm" aria-label={`${k.name}: w górę`} disabled={i === 0} onClick={() => void move(k.id, -1)}>
                <ArrowUp aria-hidden="true" className="size-3.5" />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={`${k.name}: w dół`} disabled={i === list.length - 1} onClick={() => void move(k.id, 1)}>
                <ArrowDown aria-hidden="true" className="size-3.5" />
              </Button>
              <Button variant="outline" aria-label={`${k.hidden ? "Pokaż" : "Ukryj"}: ${k.name}`} className={cn(BTN_S, "w-[68px]")} onClick={() => void toggleHidden(k)}>
                {k.hidden ? "Pokaż" : "Ukryj"}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <RowError>{error}</RowError>
      <form
        className="flex items-start gap-2.5 rounded-b-[12px] border-t border-black/[.07] bg-[#fcfcfb] px-6 py-4"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Input
            aria-label="Nowa kategoria"
            placeholder="Nowa kategoria, np. Studia"
            maxLength={30}
            value={newName}
            aria-invalid={newError !== "" || undefined}
            aria-describedby={newError ? `${id}-nowa` : undefined}
            onChange={(e) => {
              setNewName(e.target.value);
              setNewError("");
            }}
            className={cn(POLE, "w-full font-sans")}
          />
          {newError && (
            <p id={`${id}-nowa`} role="alert" className={FERR}>
              {newError}
            </p>
          )}
        </div>
        <Button type="submit" variant="outline" disabled={adding} className="h-9 border-black/10 bg-white">
          <Plus aria-hidden="true" className="size-3.5" />
          Dodaj kategorię
        </Button>
      </form>

      {dialog?.kind === "edycja" && (
        <CategoryDialog
          // A new key when the category changes, so that the form starts with its values
          key={dialog.category.id}
          category={dialog.category}
          usedColors={list.map((k) => k.color)}
          onSaved={handleSaved}
          onCancel={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "usun" && (
        <SportDialog
          alert
          kk=":: Kalendarz · kategorie"
          title={`Usunąć kategorię „${dialog.category.name}”?`}
          description="Bloki zostaną bez kategorii."
          pending={deleting}
          onClose={() => setDialog(null)}
          info={
            deleteError && (
              <p role="alert" className={cn(FERR, "mr-auto")}>
                {deleteError}
              </p>
            )
          }
          actions={
            <Button variant="destructive" className="bg-[#b42318] hover:bg-[#912018]" disabled={deleting} onClick={() => void remove(dialog.category)}>
              Usuń
            </Button>
          }
        />
      )}
    </Section>
  );
}
