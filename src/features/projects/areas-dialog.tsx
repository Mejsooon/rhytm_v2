"use client";

import { useRef, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DIALOG_CHIP, LABEL } from "@/features/learn/genres-dialog";
import { plPlural } from "@/features/sport/model";
import { BLAD_ZAPISU, FLD, SportDialog, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { deleteArea, saveArea, undoDeleteArea } from "./area-actions";
import { AreaForm } from "./area-field";
import type { Area, ProjectsData } from "./model";

const ICON = "size-7 rounded-md text-muted-foreground hover:bg-[#f4f4f5]";
const projectsLabel = (n: number) => plPlural(n, "projekt", "projekty", "projektów");

export function AreasDialog({ data, onClose }: { data: ProjectsData; onClose: () => void }) {
  // Area id, "new" or nothing
  const [form, setForm] = useState<string | null>(null);
  // The form that was just closed: its button returns to the screen together with the focus
  const [closedForm, setClosedForm] = useState<string | null>(null);
  const [moving, setMoving] = useState<{ area: Area; to: string } | null>(null);
  const [pending, setPending] = useState(false);
  const undoToast = useUndoToast();
  const inFlight = useRef(new Set<string>());

  const countIn = (id: string) => data.projects.filter((p) => p.areaId === id).length;

  function open(f: string) {
    setForm(f);
    setClosedForm(null);
  }

  function close() {
    setForm(null);
    setClosedForm(form);
  }

  function handleSaved(a: Area, before?: Area) {
    close();
    undoToast(`${before ? "Zapisano" : "Dodano"} obszar „${a.name}”`, () => (before ? saveArea(before) : deleteArea(a.id, null)));
  }

  async function remove(a: Area, to: Area | null) {
    if (inFlight.current.has(a.id)) return;
    inFlight.current.add(a.id);
    const n = countIn(a.id);
    setPending(true);
    const result = await deleteArea(a.id, to?.id ?? null).catch(() => null);
    setPending(false);
    // After a successful delete the row is about to disappear, so it stays locked until undo
    if (!result?.ok) {
      inFlight.current.delete(a.id);
      return void toast.error(result?.message ?? BLAD_ZAPISU);
    }
    setMoving(null);
    const { undo } = result;
    undoToast(
      `Usunięto obszar „${a.name}”${to ? ` · ${projectsLabel(n)} w „${to.name}”` : ""}`,
      undo === undefined
        ? undefined
        : () => {
            inFlight.current.delete(a.id);
            return undoDeleteArea(undo);
          },
    );
  }

  const others = moving ? data.areas.filter((a) => a.id !== moving.area.id) : [];
  const n = moving ? countIn(moving.area.id) : 0;

  return (
    <SportDialog
      narrow
      title={moving ? `Usunąć „${moving.area.name}”?` : "Obszary"}
      description={moving ? `Ma ${projectsLabel(n)}. Wybierz, dokąd ${n === 1 ? "go" : "je"} przenieść.` : "Każdy projekt ma jeden obszar. Puste nie pokazują się w filtrze."}
      pending={pending}
      cancelLabel={moving ? "Wróć" : null}
      onCancel={() => setMoving(null)}
      onClose={onClose}
      onEscapeKeyDown={(e) => {
        if (form === null && !moving) return;
        e.preventDefault();
        if (pending) return;
        if (moving) setMoving(null);
        else close();
      }}
      actions={
        moving ? (
          <Button
            className="bg-[#b42318] px-4 text-white hover:bg-[#9b1c13]"
            disabled={pending}
            onClick={() => void remove(moving.area, others.find((a) => a.id === moving.to) ?? null)}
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
      {moving ? (
        <div className={cn(FLD, "flex-none")}>
          <span className={LABEL}>Przenieś do</span>
          <ToggleGroup
            type="single"
            aria-label="Przenieś do"
            value={moving.to}
            onValueChange={(to) => to && setMoving({ ...moving, to })}
            spacing={1.5}
            className="w-full flex-wrap"
          >
            {others.map((a) => (
              <ToggleGroupItem key={a.id} value={a.id} className={cn(DIALOG_CHIP, "max-w-full")}>
                <span className="truncate">{a.name}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ) : (
        <>
          <ul className="m-0 flex flex-none list-none flex-col p-0">
            {data.areas.map((a) => {
              const projectCount = countIn(a.id);
              return (
                <li key={a.id} className="border-t border-black/[.07] first:border-t-0">
                  {form === a.id ? (
                    <div className="py-2">
                      <AreaForm areas={data.areas} area={a} onSaved={handleSaved} onCancel={close} />
                    </div>
                  ) : (
                    <div className="flex min-h-11 items-center gap-2.5">
                      <b className="min-w-0 flex-1 truncate text-sm font-medium" title={a.name}>
                        {a.name}
                      </b>
                      <span className="font-mono text-xs leading-4 text-[#52525b]">{projectCount > 0 && projectsLabel(projectCount)}</span>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edytuj obszar: ${a.name}`}
                        autoFocus={closedForm === a.id}
                        onClick={() => open(a.id)}
                        className={cn(ICON, "hover:text-[#18181b]")}
                      >
                        <Pencil aria-hidden="true" className="size-3.5" />
                      </Button>
                      {data.areas.length > 1 && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Usuń obszar: ${a.name}`}
                          onClick={() => {
                            if (projectCount === 0) return void remove(a, null);
                            const rest = data.areas.filter((x) => x.id !== a.id);
                            setForm(null);
                            setMoving({ area: a, to: (rest.find((x) => x.name === "Własne") ?? rest[0]).id });
                          }}
                          className={cn(ICON, "hover:text-[#b42318]")}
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
          {form === "new" && <AreaForm areas={data.areas} area={null} onSaved={handleSaved} onCancel={close} />}
          {form === null && (
            <Button
              size="sm"
              variant="outline"
              className="flex-none self-start border-black/10 bg-white text-[13.5px] has-[>svg]:px-3"
              autoFocus={closedForm === "new"}
              onClick={() => open("new")}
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
