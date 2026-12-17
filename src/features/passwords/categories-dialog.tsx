"use client";

// Category names are not secret, but must not stay on the screen after a lock, so messages go through useEntryToast.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHIP_OKNA, ETYKIETA } from "@/features/learn/genres-dialog";
import { plPlural } from "@/features/sport/model";
import { BLAD_ZAPISU, FLD, SportDialog } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { deleteCategory, saveCategory, undoDeleteCategory } from "./category-actions";
import { CategoryForm } from "./category-field";
import type { Category, PasswordsData } from "./model";
import { useEntryToast } from "./use-entry-toast";

const ICON_BUTTON = "size-7 rounded-md text-muted-foreground hover:bg-[#f4f4f5]";
const passwordCount = (n: number) => plPlural(n, "hasło", "hasła", "haseł");

export function CategoriesDialog({ data, onClose }: { data: PasswordsData; onClose: () => void }) {
  // The open form: a category id, "new" or nothing
  const [openForm, setOpenForm] = useState<string | null>(null);
  // The form closed a moment ago: its button returns to the screen together with the focus
  const [closedForm, setClosedForm] = useState<string | null>(null);
  // The category with passwords being removed and the new home chosen for them
  const [move, setMove] = useState<{ category: Category; to: string } | null>(null);
  const [pending, setPending] = useState(false);
  const router = useRouter();
  const showToast = useEntryToast();
  const inProgress = useRef(new Set<string>());

  const countIn = (id: string) => data.entries.filter((e) => e.categoryId === id).length;

  function open(f: string) {
    setOpenForm(f);
    setClosedForm(null);
  }

  function close() {
    setOpenForm(null);
    setClosedForm(openForm);
  }

  function handleSaved(c: Category, before?: Category) {
    close();
    showToast(
      `${before ? "Zapisano" : "Dodano"} kategorię „${c.name}”`,
      `${before ? "Zapisano" : "Dodano"} kategorię`,
      () => (before ? saveCategory(before) : deleteCategory(c.id, null)),
    );
  }

  async function remove(c: Category, to: Category | null) {
    if (inProgress.current.has(c.id)) return;
    inProgress.current.add(c.id);
    const n = countIn(c.id);
    setPending(true);
    const result = await deleteCategory(c.id, to?.id ?? null).catch(() => null);
    setPending(false);
    // After a successful removal the row is about to disappear, so it stays blocked until "Cofnij"
    if (!result?.ok) {
      inProgress.current.delete(c.id);
      toast.error(result?.message ?? BLAD_ZAPISU);
      // For example a password added in another tab: the fresh list shows that a target must be chosen
      return router.refresh();
    }
    setMove(null);
    const { undo } = result;
    showToast(
      `Usunięto kategorię „${c.name}”${to ? ` · ${passwordCount(n)} w „${to.name}”` : ""}`,
      "Usunięto kategorię",
      undo === undefined
        ? undefined
        : () => {
            inProgress.current.delete(c.id);
            return undoDeleteCategory(undo);
          },
    );
  }

  const others = move ? data.categories.filter((c) => c.id !== move.category.id) : [];
  const n = move ? countIn(move.category.id) : 0;

  return (
    <SportDialog
      narrow
      title={move ? `Usunąć „${move.category.name}”?` : "Kategorie"}
      description={move ? `Ma ${passwordCount(n)}. Wybierz, dokąd je przenieść.` : "Każde hasło ma jedną kategorię. Puste nie pokazują się w zakładkach."}
      pending={pending}
      cancelLabel={move ? "Wróć" : null}
      onCancel={() => setMove(null)}
      onClose={onClose}
      onEscapeKeyDown={(e) => {
        if (openForm === null && !move) return;
        e.preventDefault();
        if (pending) return;
        if (move) setMove(null);
        else close();
      }}
      actions={
        move ? (
          <Button
            className="bg-[#b42318] px-4 text-white hover:bg-[#9b1c13]"
            disabled={pending}
            onClick={() => void remove(move.category, others.find((c) => c.id === move.to) ?? null)}
          >
            Przenieś i usuń
          </Button>
        ) : (
          <Button className="px-4" onClick={onClose}>
            Gotowe
          </Button>
        )
      }
    >
      {move ? (
        <div className={cn(FLD, "flex-none")}>
          <span className={ETYKIETA}>Przenieś do</span>
          <ToggleGroup
            type="single"
            aria-label="Przenieś do"
            value={move.to}
            onValueChange={(to) => to && setMove({ ...move, to })}
            spacing={1.5}
            className="w-full flex-wrap"
          >
            {others.map((c) => (
              <ToggleGroupItem key={c.id} value={c.id} className={cn(CHIP_OKNA, "max-w-full")}>
                <span className="truncate">{c.name}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ) : (
        <>
          <ul className="m-0 flex flex-none list-none flex-col p-0">
            {data.categories.map((c) => {
              const entryCount = countIn(c.id);
              return (
                <li key={c.id} className="border-t border-black/[.07] first:border-t-0">
                  {openForm === c.id ? (
                    <div className="py-2">
                      <CategoryForm categories={data.categories} category={c} onSaved={handleSaved} onCancel={close} />
                    </div>
                  ) : (
                    <div className="flex min-h-11 items-center gap-2.5">
                      <b className="min-w-0 flex-1 truncate text-sm font-medium" title={c.name}>
                        {c.name}
                      </b>
                      <span className="font-mono text-xs leading-4 text-[#52525b]">{entryCount > 0 && passwordCount(entryCount)}</span>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edytuj kategorię: ${c.name}`}
                        autoFocus={closedForm === c.id}
                        onClick={() => open(c.id)}
                        className={cn(ICON_BUTTON, "hover:text-[#18181b]")}
                      >
                        <Pencil aria-hidden="true" className="size-3.5" />
                      </Button>
                      {data.categories.length > 1 && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Usuń kategorię: ${c.name}`}
                          onClick={() => {
                            if (entryCount === 0) return void remove(c, null);
                            const rest = data.categories.filter((x) => x.id !== c.id);
                            setOpenForm(null);
                            setMove({ category: c, to: (rest.find((x) => x.name === "Prywatne") ?? rest[0]).id });
                          }}
                          className={cn(ICON_BUTTON, "hover:text-[#b42318]")}
                        >
                          <Trash2 aria-hidden="true" className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {openForm === "new" && <CategoryForm categories={data.categories} category={null} onSaved={handleSaved} onCancel={close} />}
          {openForm === null && (
            <Button
              size="sm"
              variant="outline"
              className="flex-none self-start border-black/10 bg-white text-[13.5px] has-[>svg]:px-3"
              autoFocus={closedForm === "new"}
              onClick={() => open("new")}
            >
              <Plus aria-hidden="true" className="size-[13px]" />
              Nowa kategoria
            </Button>
          )}
        </>
      )}
    </SportDialog>
  );
}
