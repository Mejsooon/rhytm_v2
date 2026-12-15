"use client";

// Kategorie haseł (CMPasswords AD, A): lista z edycją w wierszu; usunięcie kategorii z hasłami pyta, dokąd je przenieść.
// Nazwy kategorii nie są tajne, ale po blokadzie nie mogą zostać na ekranie, więc komunikaty idą przez useEntryToast.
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

const IKONA = "size-7 rounded-md text-muted-foreground hover:bg-[#f4f4f5]";
const hasla = (n: number) => plPlural(n, "hasło", "hasła", "haseł");

export function CategoriesDialog({ data, onClose }: { data: PasswordsData; onClose: () => void }) {
  // Otwarty formularz: id kategorii, „nowy” albo nic
  const [formularz, setFormularz] = useState<string | null>(null);
  // Formularz zamknięty przed chwilą: jego przycisk wraca na ekran razem z fokusem
  const [zamkniety, setZamkniety] = useState<string | null>(null);
  // Usuwana kategoria z hasłami i wybrany nowy dom dla nich
  const [przenosiny, setPrzenosiny] = useState<{ category: Category; to: string } | null>(null);
  const [pending, setPending] = useState(false);
  const router = useRouter();
  const komunikat = useEntryToast();
  const wToku = useRef(new Set<string>());

  const ile = (id: string) => data.entries.filter((e) => e.categoryId === id).length;

  function otworz(f: string) {
    setFormularz(f);
    setZamkniety(null);
  }

  function zamknij() {
    setFormularz(null);
    setZamkniety(formularz);
  }

  function zapisana(c: Category, before?: Category) {
    zamknij();
    komunikat(
      `${before ? "Zapisano" : "Dodano"} kategorię „${c.name}”`,
      `${before ? "Zapisano" : "Dodano"} kategorię`,
      () => (before ? saveCategory(before) : deleteCategory(c.id, null)),
    );
  }

  async function usun(c: Category, to: Category | null) {
    if (wToku.current.has(c.id)) return;
    wToku.current.add(c.id);
    const n = ile(c.id);
    setPending(true);
    const w = await deleteCategory(c.id, to?.id ?? null).catch(() => null);
    setPending(false);
    // Po udanym usunięciu wiersz zaraz zniknie, więc zostaje zablokowany do „Cofnij”
    if (!w?.ok) {
      wToku.current.delete(c.id);
      toast.error(w?.message ?? BLAD_ZAPISU);
      // Np. hasło dodane w innej karcie: świeża lista pokaże, że trzeba wybrać, dokąd je przenieść
      return router.refresh();
    }
    setPrzenosiny(null);
    const { undo } = w;
    komunikat(
      `Usunięto kategorię „${c.name}”${to ? ` · ${hasla(n)} w „${to.name}”` : ""}`,
      "Usunięto kategorię",
      undo === undefined
        ? undefined
        : () => {
            wToku.current.delete(c.id);
            return undoDeleteCategory(undo);
          },
    );
  }

  const inne = przenosiny ? data.categories.filter((c) => c.id !== przenosiny.category.id) : [];
  const n = przenosiny ? ile(przenosiny.category.id) : 0;

  return (
    <SportDialog
      narrow
      title={przenosiny ? `Usunąć „${przenosiny.category.name}”?` : "Kategorie"}
      description={przenosiny ? `Ma ${hasla(n)}. Wybierz, dokąd je przenieść.` : "Każde hasło ma jedną kategorię. Puste nie pokazują się w zakładkach."}
      pending={pending}
      cancelLabel={przenosiny ? "Wróć" : null}
      onCancel={() => setPrzenosiny(null)}
      onClose={onClose}
      onEscapeKeyDown={(e) => {
        if (formularz === null && !przenosiny) return;
        e.preventDefault();
        if (pending) return;
        if (przenosiny) setPrzenosiny(null);
        else zamknij();
      }}
      actions={
        przenosiny ? (
          <Button
            className="bg-[#b42318] px-4 text-white hover:bg-[#9b1c13]"
            disabled={pending}
            onClick={() => void usun(przenosiny.category, inne.find((c) => c.id === przenosiny.to) ?? null)}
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
      {przenosiny ? (
        <div className={cn(FLD, "flex-none")}>
          <span className={ETYKIETA}>Przenieś do</span>
          <ToggleGroup
            type="single"
            aria-label="Przenieś do"
            value={przenosiny.to}
            onValueChange={(to) => to && setPrzenosiny({ ...przenosiny, to })}
            spacing={1.5}
            className="w-full flex-wrap"
          >
            {inne.map((c) => (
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
              const wpisow = ile(c.id);
              return (
                <li key={c.id} className="border-t border-black/[.07] first:border-t-0">
                  {formularz === c.id ? (
                    <div className="py-2">
                      <CategoryForm categories={data.categories} category={c} onSaved={zapisana} onCancel={zamknij} />
                    </div>
                  ) : (
                    <div className="flex min-h-11 items-center gap-2.5">
                      <b className="min-w-0 flex-1 truncate text-sm font-medium" title={c.name}>
                        {c.name}
                      </b>
                      <span className="font-mono text-xs leading-4 text-[#52525b]">{wpisow > 0 && hasla(wpisow)}</span>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edytuj kategorię: ${c.name}`}
                        autoFocus={zamkniety === c.id}
                        onClick={() => otworz(c.id)}
                        className={cn(IKONA, "hover:text-[#18181b]")}
                      >
                        <Pencil aria-hidden="true" className="size-3.5" />
                      </Button>
                      {data.categories.length > 1 && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Usuń kategorię: ${c.name}`}
                          onClick={() => {
                            if (wpisow === 0) return void usun(c, null);
                            const reszta = data.categories.filter((x) => x.id !== c.id);
                            setFormularz(null);
                            setPrzenosiny({ category: c, to: (reszta.find((x) => x.name === "Prywatne") ?? reszta[0]).id });
                          }}
                          className={cn(IKONA, "hover:text-[#b42318]")}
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
          {formularz === "nowy" && <CategoryForm categories={data.categories} category={null} onSaved={zapisana} onCancel={zamknij} />}
          {formularz === null && (
            <Button
              size="sm"
              variant="outline"
              className="flex-none self-start border-black/10 bg-white text-[13.5px] has-[>svg]:px-3"
              autoFocus={zamkniety === "nowy"}
              onClick={() => otworz("nowy")}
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
