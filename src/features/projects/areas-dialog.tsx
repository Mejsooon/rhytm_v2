"use client";

// Obszary projektów (CMProjects AD, .gl): lista z edycją w wierszu; usunięcie obszaru z projektami pyta, dokąd je przenieść
import { useRef, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHIP_OKNA, ETYKIETA } from "@/features/learn/genres-dialog";
import { plPlural } from "@/features/sport/model";
import { BLAD_ZAPISU, FLD, SportDialog, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { deleteArea, saveArea, undoDeleteArea } from "./area-actions";
import { AreaForm } from "./area-field";
import type { Area, ProjectsData } from "./model";

const IKONA = "size-7 rounded-md text-muted-foreground hover:bg-[#f4f4f5]";
const projekty = (n: number) => plPlural(n, "projekt", "projekty", "projektów");

export function AreasDialog({ data, onClose }: { data: ProjectsData; onClose: () => void }) {
  // Otwarty formularz: id obszaru, „nowy” albo nic
  const [formularz, setFormularz] = useState<string | null>(null);
  // Formularz zamknięty przed chwilą: jego przycisk wraca na ekran razem z fokusem
  const [zamkniety, setZamkniety] = useState<string | null>(null);
  // Usuwany obszar z projektami i wybrany nowy obszar
  const [przenosiny, setPrzenosiny] = useState<{ area: Area; to: string } | null>(null);
  const [pending, setPending] = useState(false);
  const undoToast = useUndoToast();
  const wToku = useRef(new Set<string>());

  const ile = (id: string) => data.projects.filter((p) => p.areaId === id).length;

  function otworz(f: string) {
    setFormularz(f);
    setZamkniety(null);
  }

  function zamknij() {
    setFormularz(null);
    setZamkniety(formularz);
  }

  function zapisany(a: Area, before?: Area) {
    zamknij();
    undoToast(`${before ? "Zapisano" : "Dodano"} obszar „${a.name}”`, () => (before ? saveArea(before) : deleteArea(a.id, null)));
  }

  async function usun(a: Area, to: Area | null) {
    if (wToku.current.has(a.id)) return;
    wToku.current.add(a.id);
    const n = ile(a.id);
    setPending(true);
    const w = await deleteArea(a.id, to?.id ?? null).catch(() => null);
    setPending(false);
    // Po udanym usunięciu wiersz zaraz zniknie, więc zostaje zablokowany do „Cofnij”
    if (!w?.ok) {
      wToku.current.delete(a.id);
      return void toast.error(w?.message ?? BLAD_ZAPISU);
    }
    setPrzenosiny(null);
    const { undo } = w;
    undoToast(
      `Usunięto obszar „${a.name}”${to ? ` · ${projekty(n)} w „${to.name}”` : ""}`,
      undo === undefined
        ? undefined
        : () => {
            wToku.current.delete(a.id);
            return undoDeleteArea(undo);
          },
    );
  }

  const inne = przenosiny ? data.areas.filter((a) => a.id !== przenosiny.area.id) : [];
  const n = przenosiny ? ile(przenosiny.area.id) : 0;

  return (
    <SportDialog
      narrow
      title={przenosiny ? `Usunąć „${przenosiny.area.name}”?` : "Obszary"}
      description={przenosiny ? `Ma ${projekty(n)}. Wybierz, dokąd ${n === 1 ? "go" : "je"} przenieść.` : "Każdy projekt ma jeden obszar. Puste nie pokazują się w filtrze."}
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
            onClick={() => void usun(przenosiny.area, inne.find((a) => a.id === przenosiny.to) ?? null)}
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
            {inne.map((a) => (
              <ToggleGroupItem key={a.id} value={a.id} className={cn(CHIP_OKNA, "max-w-full")}>
                <span className="truncate">{a.name}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ) : (
        <>
          <ul className="m-0 flex flex-none list-none flex-col p-0">
            {data.areas.map((a) => {
              const projektow = ile(a.id);
              return (
                <li key={a.id} className="border-t border-black/[.07] first:border-t-0">
                  {formularz === a.id ? (
                    <div className="py-2">
                      <AreaForm areas={data.areas} area={a} onSaved={zapisany} onCancel={zamknij} />
                    </div>
                  ) : (
                    <div className="flex min-h-11 items-center gap-2.5">
                      <b className="min-w-0 flex-1 truncate text-sm font-medium" title={a.name}>
                        {a.name}
                      </b>
                      <span className="font-mono text-xs leading-4 text-[#52525b]">{projektow > 0 && projekty(projektow)}</span>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edytuj obszar: ${a.name}`}
                        autoFocus={zamkniety === a.id}
                        onClick={() => otworz(a.id)}
                        className={cn(IKONA, "hover:text-[#18181b]")}
                      >
                        <Pencil aria-hidden="true" className="size-3.5" />
                      </Button>
                      {data.areas.length > 1 && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Usuń obszar: ${a.name}`}
                          onClick={() => {
                            if (projektow === 0) return void usun(a, null);
                            const reszta = data.areas.filter((x) => x.id !== a.id);
                            setFormularz(null);
                            setPrzenosiny({ area: a, to: (reszta.find((x) => x.name === "Własne") ?? reszta[0]).id });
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
          {formularz === "nowy" && <AreaForm areas={data.areas} area={null} onSaved={zapisany} onCancel={zamknij} />}
          {formularz === null && (
            <Button
              size="sm"
              variant="outline"
              className="flex-none self-start border-black/10 bg-white text-[13.5px] has-[>svg]:px-3"
              autoFocus={zamkniety === "nowy"}
              onClick={() => otworz("nowy")}
            >
              <Plus aria-hidden="true" className="size-[13px]" />
              Nowy obszar
            </Button>
          )}
        </>
      )}
    </SportDialog>
  );
}
